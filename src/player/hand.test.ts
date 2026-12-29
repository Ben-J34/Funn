import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASES, type Matter } from '../craft/matter';
import type { Items } from '../world/items';
import type { Models } from '../world/models';
import type { Textures } from '../world/textures';
import { GRIPS, Hand, MOVES, type Motion } from './hand';

const map = new THREE.Texture(), gait = { sway: 0, dip: 0, amount: 0 } as never, ahead = new THREE.Vector3(0, 0, -1);
let main: THREE.SkinnedMesh;
beforeAll(async () => {
  const file = readFileSync(new URL('../assets/bras/bras.glb', import.meta.url));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, '');
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) main = o as THREE.SkinnedMesh; });
});

/** Un manche d'un mètre suffit : seule compte la façon de le tenir. */
const items = { mesh: () => new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6)) } as unknown as Items;
const held = (plan: Matter['plan']): Matter => ({ ...BASES.bois, plan });

/** Avant-bras tel qu'il est dessiné, dans le repère de l'œil : vingt points, du poignet au bout coupé. */
function forearm(hand: Hand): THREE.Vector3[] {
  const { rig, bend, fingers } = hand as unknown as { rig: { wrist: THREE.Vector3; fore: THREE.Vector3; geometry: THREE.BufferGeometry }; bend: { axis: { value: THREE.Vector3 }; angle: { value: number } }; fingers: THREE.Group };
  hand.group.updateMatrixWorld(true);
  const skin = rig.geometry.attributes.position as THREE.BufferAttribute, p = new THREE.Vector3();
  let long = 0;
  for (let i = 0; i < skin.count; i++) long = Math.max(long, p.fromBufferAttribute(skin, i).sub(rig.wrist).dot(rig.fore));
  const way = rig.fore.clone().applyAxisAngle(bend.axis.value, bend.angle.value);
  return Array.from({ length: 20 }, (_, i) => fingers.localToWorld(rig.wrist.clone().addScaledVector(way, (long / 20) * (i + 1))));
}

/** Gestes que chaque objet reçoit vraiment. */
const PLAYED: [Matter['plan'] | null, Motion[]][] = [
  ...(['hache', 'coupecoupe', 'masse', 'cognee', 'houe', 'pic', 'pelle', 'torche', 'fanal'] as const).map((p): [Matter['plan'], Motion[]] => [p, ['frapper', 'affuter', 'poser', 'prendre']]),
  ['couteau', ['piquer', 'frapper', 'affuter', 'poser', 'prendre']], ['lance', ['piquer', 'darder', 'affuter', 'poser', 'prendre']], ['rame', ['ramer', 'poser', 'prendre']],
  ['canne', ['ligne', 'ferrer', 'prendre']], ['longuevue', ['poser', 'prendre']], ['panier', ['poser', 'prendre']],
  [undefined, ['lancer', 'affuter', 'manger', 'poser', 'prendre']], [null, ['saluer', 'poser', 'prendre']],
];

describe('gestes', () => {
  it('couvre toutes les prises et tous les gestes', () => {
    expect(Object.keys(GRIPS).filter((p) => !PLAYED.some(([q]) => q === p))).toEqual([]);
    expect(Object.keys(MOVES).filter((m) => !PLAYED.some(([, l]) => l.includes(m as Motion)))).toEqual([]);
  });

  // L'image la plus large et la plus haute que l'on croise : un téléphone couché, un écran carré.
  it.each([false, true])('ne montre jamais le bout coupé du bras, ni un bras qui remonte dans l’œil (tactile : %s)', (touch) => {
    const eye = new THREE.PerspectiveCamera(68, 2.25, 0.08, 10), seen: string[] = [];
    for (const [plan, motions] of PLAYED) for (const motion of motions) {
      const hand = new Hand({ noise: map } as unknown as Textures, { main, peau: { c: map, d: map } } as unknown as Models, touch);
      hand.aspect = 2.25;
      let now = 0;
      const run = (n: number, each?: (i: number) => void) => { for (let i = 0; i < n; i++) { hand.update(1 / 60, (now += 1 / 60), gait, ahead); each?.(i); } };
      // Mains vides juste après la canne : la pose ne doit rien garder d'elle.
      if (plan === null) { hand.hold(held('canne'), items); run(60); hand.hold(null, items); } else hand.hold(held(plan), items);
      run(60);
      hand.play(motion);
      run(110, (i) => {
        const arm = forearm(hand), end = arm[arm.length - 1], shot = end.clone().project(eye);
        if (end.z < -0.08 && Math.abs(shot.x) < 1 && Math.abs(shot.y) < 1) seen.push(`${plan} ${motion} ${i} : bout visible`);
        if (arm.some((p) => p.z > -0.12 && p.z < 0 && Math.hypot(p.x, p.y) < 0.09)) seen.push(`${plan} ${motion} ${i} : dans l’œil`);
      });
    }
    expect([...new Set(seen.map((s) => s.replace(/ \d+ /, ' ')))]).toEqual([]);
  }, 60_000); // tous les gestes, image par image : long quand la machine est chargée
});
