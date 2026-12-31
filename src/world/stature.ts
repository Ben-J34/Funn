import * as THREE from 'three/webgpu';
import { add, type Rig, type V3 } from './reach';
import type { Frame, Mark } from './signs';

/** Les mesures d'un corps au repos, dans le repère du buste : de quoi placer ses mains sans les enfoncer dans sa poitrine. */
export interface Stature { rigs: { L: Rig; R: Rig }; frame: Frame; /** Les yeux. */ eyes: V3 }

export function statureOf(scene: THREE.Object3D, bones: Record<string, THREE.Bone>): Stature {
  const pos = (name: string): V3 => bones[name].position.toArray() as V3;
  // Au repos, aucun os n'est tourné : les positions s'ajoutent.
  const chain = (...names: string[]) => names.reduce<V3>((s, n) => add(s, pos(n)), [0, 0, 0]);
  const rig = (k: 'L' | 'R'): Rig => {
    const side = k === 'L' ? 1 : -1, hand = (n: string) => pos(`finger${n}${k}`), wrist = chain(`clavicle${k}`, `upperarm01${k}`, `lowerarm01${k}`, `lowerarm02${k}`, `wrist${k}`);
    const knuckles = hand('3-1');
    // Au repos, la paume regarde la cuisse.
    return { side, collar: pos(`clavicle${k}`), shoulder: chain(`clavicle${k}`, `upperarm01${k}`), elbow: chain(`clavicle${k}`, `upperarm01${k}`, `lowerarm01${k}`), wrist, knuckles, tip: [knuckles[0] * 1.9, knuckles[1] * 1.55, knuckles[2] * 1.55], palm: [-side, 0, 0] };
  };
  const L = rig('L'), R = rig('R'), chest = new THREE.Vector3().setFromMatrixPosition(bones.spine01.matrixWorld), scale = bones.spine01.getWorldScale(new THREE.Vector3()).x;
  const points: V3[] = [];
  for (const name of ['peau', 'tissu']) {
    const mesh = scene.getObjectByName(name) as THREE.SkinnedMesh | undefined;
    if (!mesh?.isSkinnedMesh) continue;
    const { bones: all, boneInverses } = mesh.skeleton, rest = all[0].matrixWorld.clone().multiply(boneInverses[0]), p = mesh.geometry.attributes.position, at = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) points.push(at.fromBufferAttribute(p, i).applyMatrix4(rest).sub(chest).divideScalar(scale).toArray() as V3);
  }
  /** Jusqu'où le corps avance à cette hauteur ; ou jusqu'où il s'élargit. */
  const out = (x: number, y: number, axis: 0 | 2, or: number) => points.reduce((n, p) => (Math.abs(p[1] - y) < 0.035 && (axis ? Math.abs(p[0] - x) < 0.045 : p[0] < 0 && p[0] > -0.23) ? Math.max(n, axis ? p[2] : -p[0]) : n), or);
  const head = chain('neck01', 'neck03', 'head'), eye = add(head, pos('eyeR')), y = (L.shoulder[1] + R.shoulder[1]) / 2, arm = Math.hypot(...add(R.elbow, R.shoulder, -1)) + Math.hypot(...add(R.wrist, R.elbow, -1));
  const heart = y - 0.2 * arm, belly = y - 0.66 * arm, hip = y - 0.78 * arm;
  const marks: Record<Mark, V3> = {
    epaules: [0, y, (L.shoulder[2] + R.shoulder[2]) / 2], bouche: [0, eye[1] - 0.068, out(0, eye[1] - 0.068, 2, eye[2]) + 0.005], front: [0, eye[1] + 0.042, out(0, eye[1] + 0.045, 2, eye[2]) + 0.012], oreille: [0.085, eye[1] - 0.01, eye[2] - 0.08],
    coeur: [-0.035, heart, out(0, heart, 2, 0.08) + 0.012], ventre: [0.02, belly, out(0, belly, 2, 0.08) + 0.014], cou: [0.02, y + 0.03, out(0, y + 0.03, 2, 0.05) + 0.012], hanche: [out(0, hip, 0, 0.14) + 0.015, hip, 0.03],
  };
  return { rigs: { L, R }, frame: { arm, marks }, eyes: [0, eye[1], eye[2]] };
}
