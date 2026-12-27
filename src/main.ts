import * as THREE from 'three/webgpu';
import { isTouch, pickQuality } from './core/quality';
import { createView } from './core/renderer';
import { Game } from './game';
import { Ocean } from './ocean/ocean';
import { Player } from './player/player';
import { bindTouch } from './player/touch';
import { Hud } from './ui/hud';
import { Sound } from './audio/sound';
import { Climate } from './survival/climate';
import { Rain } from './world/rain';
import { SkyCycle, createSky, sunDir } from './world/sky';
import { WORLD_SIZE, heightAt, shoreZ } from './world/terrain';
import { rockMaterial, soaked, terrainMaterial, windForce, woodMaterial } from './world/materials';
import { Animals } from './world/animals';
import { Camp } from './world/camp';
import { Effects } from './world/effects';
import { Items } from './world/items';
import { Raft } from './world/raft';
import { Tackle } from './world/tackle';
import { createGrass, createTrees } from './world/plants';
import { createRocks } from './world/rocks';
import { createDebris, createWreck } from './world/wreck';
import { createTextures } from './world/textures';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const start = document.getElementById('start') as HTMLButtonElement;

function buildTerrain(segments: number, material: THREE.Material): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

async function boot(): Promise<void> {
  const q = pickQuality();
  const view = await createView(canvas, q);
  const { renderer } = view;
  const sound = new Sound();
  const climate = new Climate();
  const hud = new Hud(q, view.backend, sound, view.adapt);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.08, 1200);
  const tex = createTextures(q.textureSize);

  const sky = createSky(tex);
  scene.add(sky.dome);
  scene.fogNode = sky.fogNode;

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(q.shadowSize);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -38;
  sun.shadow.camera.right = sun.shadow.camera.top = 38;
  sun.shadow.camera.far = 220;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);
  const cycle = new SkyCycle(renderer, scene, sky.bakeScene, sun, q.skyStep);
  cycle.onLightning = (far) => sound.thunder(far);
  cycle.update(climate, 0);
  const rain = new Rain(q);
  scene.add(rain.mesh);

  const terrain = buildTerrain(q.terrainSegments, terrainMaterial(tex));
  scene.add(terrain);

  const rocks = createRocks(q, rockMaterial(tex));
  const debris = createDebris(woodMaterial(tex, 0x5b4c3e, 0.4));
  const wreck = createWreck(woodMaterial(tex, 0x2c2622, 0.6));
  scene.add(rocks.group, debris, createGrass(q), wreck.group);
  const trees = await createTrees(q);
  scene.add(trees.group);

  const ocean = new Ocean(q, view.backend === 'WebGPU', tex, sky.skyColor);
  scene.add(ocean.mesh);

  const spawnZ = shoreZ(0) - 9;
  const spawn = new THREE.Vector3(0, heightAt(0, spawnZ) + 1.7, spawnZ);
  const player = new Player(camera, isTouch);
  await player.init(scene, canvas, [terrain, rocks.collider, debris, wreck.collider, ...trees.collider], spawn, -0.25);
  if (isTouch) bindTouch(player.body);

  const items = new Items(tex, rocks.collider);
  const effects = new Effects(q, tex);
  scene.add(items.group, effects.group);
  const raft = new Raft(items, ocean.surface);
  // La caméra porte l'objet tenu : elle doit appartenir à la scène.
  const animals = new Animals(items);
  const camp = new Camp(items);
  const tackle = new Tackle(items);
  scene.add(raft.group, animals.group, camp.group, tackle.group);
  const game = new Game({ player, items, effects, raft, animals, camp, tackle, camera, spawn, sea: ocean.surface, climate, sound }, isTouch);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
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

  const eye = new THREE.Vector3();
  const clock = new THREE.Timer();
  renderer.setAnimationLoop((t) => {
    clock.update(t);
    const dt = Math.min(clock.getDelta(), 0.1);
    game.sail(dt, clock.getElapsed());
    player.update(dt);
    camera.getWorldPosition(eye);
    sky.dome.position.copy(eye);
    // L'ombre suit le joueur par pas entiers, sinon ses bords scintillent.
    sun.target.position.set(Math.round(eye.x / 4) * 4, 0, Math.round(eye.z / 4) * 4);
    sun.position.copy(sun.target.position).addScaledVector(sunDir.value, 110);
    game.update(dt, clock.getElapsed());
    cycle.update(climate, dt);
    rain.update(climate.rain, eye, game.sheltered);
    soaked.value = climate.soaked;
    windForce.value = 1 + 0.9 * climate.clouds;
    if (raft.exists) ocean.calm.value.set(raft.group.position.x, raft.group.position.z);
    ocean.update(renderer, camera, eye, clock.getElapsed());
    view.render(scene, camera);
    hud.tick();
  });

  if (import.meta.env.DEV) Object.assign(window, { funn: { THREE, game, tackle, climate, cycle, sound, raft, animals, camp, items, effects, player, camera, scene, ocean, renderer, view } });

  start.disabled = false;
  start.textContent = 'Commencer';
  document.getElementById('keys')!.textContent = isTouch
    ? 'Pouce gauche : marcher (pousser loin pour courir). Pouce droit : regarder.'
    : 'ZQSD ou flèches : marcher · Maj : courir · Espace : sauter · Souris : regarder · E : prendre · F ou clic : utiliser · R ou molette : changer d’objet · Tab : atelier · M : son';
  start.onclick = () => {
    document.getElementById('intro')!.classList.add('gone');
    document.getElementById('game')!.hidden = false;
    sound.start();
    game.start();
    game.toast('Le froid gagne. Fouille la plage et les pins, puis ouvre l’atelier : deux choses dures, pour commencer.');
    if (!isTouch) canvas.requestPointerLock()?.catch?.(() => {});
  };
}

boot().catch((err: unknown) => {
  console.error(err);
  start.textContent = 'Impossible de démarrer : ce navigateur n’a ni WebGPU ni WebGL 2.';
});
