import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Matter } from '../craft/matter';
import type { Garb } from '../survival/customs';
import type { Items } from './items';
import { metalKin } from './pottery';

/**
 * Ce que les gens portent sur eux en plus de leurs vêtements : bijoux, chapeau, outil. Rien n'est chargé : tout se calcule d'après leur corps,
 * dans les matières déjà là. Chaque chose suit un os.
 */
type Ring = { bone: string; /** De l'os au repos à l'anneau couché dans son plan. */ at: THREE.Matrix4; wide: number; deep: number };
export interface Girths { neck: Ring; left: Ring; right: Ring; /** Haut du crâne, cheveux compris, dans l'os de la tête ; et son tour. */ crown: THREE.Matrix4; hat: number; /** Os du bassin et du dos : côté de la hanche droite, creux des épaules. */ hip: THREE.Matrix4; back: THREE.Matrix4 }

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Prend les mesures du corps au repos, une fois. */
export function girths(scene: THREE.Object3D, bones: Record<string, THREE.Bone>): Girths {
  const points = (name: string): THREE.Vector3[] => {
    const mesh = scene.getObjectByName(name) as THREE.SkinnedMesh | undefined;
    if (!mesh?.isSkinnedMesh) return [];
    const { bones: all, boneInverses } = mesh.skeleton, rest = all[0].matrixWorld.clone().multiply(boneInverses[0]), p = mesh.geometry.attributes.position;
    return Array.from({ length: p.count }, (_, i) => v().fromBufferAttribute(p, i).applyMatrix4(rest));
  };
  const skin = points('peau'), hair = points('cheveux'), cloth = points('tissu'), spot = (b: string) => v().setFromMatrixPosition(bones[b].matrixWorld);
  /** Anneau autour du membre qui va de `from` vers `to`, à la part `t`. */
  const ring = (bone: string, from: THREE.Vector3, to: THREE.Vector3, t: number, reach: number): Ring => {
    const y = to.clone().sub(from).normalize(), at = from.clone().lerp(to, t), z = v(0, 0, 1).addScaledVector(y, -y.z).normalize(), x = y.clone().cross(z), near = skin.map((p) => p.clone().sub(at)).filter((p) => Math.abs(p.dot(y)) < 0.011 && p.length() < reach);
    const side = (axis: THREE.Vector3) => near.reduce(([a, b], p) => [Math.min(a, p.dot(axis)), Math.max(b, p.dot(axis))], [0.03, -0.03].map((k) => (near.length ? -k * 1e3 * -1 : -k)));
    const [xa, xb] = side(x), [za, zb] = side(z);
    at.addScaledVector(x, (xa + xb) / 2).addScaledVector(z, (za + zb) / 2);
    const world = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
    return { bone, at: bones[bone].matrixWorld.clone().invert().multiply(world), wide: (xb - xa) / 2, deep: (zb - za) / 2 };
  };
  const inside = (bone: string, m: THREE.Matrix4) => bones[bone].matrixWorld.clone().invert().multiply(m);
  const neck = spot('neck01'), head = spot('head'), top = [...skin, ...hair].filter((p) => Math.hypot(p.x - head.x, p.z - head.z) < 0.09).reduce((n, p) => Math.max(n, p.y), head.y + 0.1);
  const rim = [...skin, ...hair].filter((p) => Math.abs(p.y - (top - 0.075)) < 0.02 && Math.hypot(p.x - head.x, p.z - head.z) < 0.16), mid = rim.reduce((s, p) => s.addScaledVector(p, 1 / rim.length), v());
  const waist = spot('spine04').y, belt = [...skin, ...cloth].filter((p) => Math.abs(p.y - waist) < 0.03 && p.x < 0 && p.x > -0.24), hip = belt.reduce((n, p) => Math.min(n, p.x), -0.14);
  const chest = spot('spine01').y, behind = [...skin, ...cloth, ...hair].filter((p) => Math.abs(p.y - chest) < 0.12 && Math.abs(p.x) < 0.12).reduce((n, p) => Math.min(n, p.z), -0.1);
  return {
    neck: ring('neck01', neck, head, 0.3, 0.1), left: ring('lowerarm02L', spot('lowerarm02L'), spot('wristL'), 0.86, 0.06), right: ring('lowerarm02R', spot('lowerarm02R'), spot('wristR'), 0.86, 0.06),
    crown: inside('head', new THREE.Matrix4().makeRotationX(-0.12).setPosition(mid.x, top - 0.075, mid.z)), hat: rim.reduce((n, p) => Math.max(n, Math.hypot(p.x - mid.x, p.z - mid.z)), 0.08),
    hip: inside('root', new THREE.Matrix4().makeTranslation(hip - 0.012, waist, 0.02)), back: inside('spine01', new THREE.Matrix4().makeTranslation(0, chest, behind - 0.02)),
  };
}

/** Collier ouvert sur le devant, ses bouts enroulés ; `turns` tours pour un poignet. */
const torque = (thick: number, gap: number): THREE.BufferGeometry => {
  const arc = Math.PI * 2 - gap, end = (a: number) => new THREE.SphereGeometry(thick * 1.9, 8, 6).translate(Math.cos(a), Math.sin(a), 0);
  // Le bijou est couché dans le plan de l'anneau : z du corps vers l'avant, là où il s'ouvre.
  return mergeGeometries([new THREE.TorusGeometry(1, thick, 7, 40, arc), end(0), end(arc)]).rotateZ(Math.PI / 2 + gap / 2).rotateX(Math.PI / 2);
};
const cuff = (thick: number): THREE.BufferGeometry => mergeGeometries([-1, 0, 1].map((k) => new THREE.TorusGeometry(1, thick * (k ? 1 : 1.5), 6, 26).rotateX(Math.PI / 2).translate(0, k * thick * 2.1, 0)));
const beads = (n: number, r: number): THREE.BufferGeometry => mergeGeometries(Array.from({ length: n }, (_, i) => new THREE.SphereGeometry(r * (0.8 + 0.35 * Math.abs(Math.sin(i * 2.7))), 8, 6).translate(Math.sin((i / n) * Math.PI * 2), 0, Math.cos((i / n) * Math.PI * 2))));
/** Large paille tressée, un peu affaissée au bord. */
const BRIM = (() => {
  const g = new THREE.LatheGeometry([[0, 0.115], [0.035, 0.108], [0.085, 0.07], [0.12, 0.012], [0.17, -0.012], [0.225, -0.034], [0.228, -0.04], [0.17, -0.019], [0.12, 0.002], [0.08, 0.06], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 30), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.008 * Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 3) * Math.hypot(p.getX(i), p.getZ(i)) * 6);
  g.computeVertexNormals();
  return g;
})();
const FORMS = { terre: { neck: beads(24, 0.12), arm: beads(13, 0.17) }, metal: { neck: torque(0.085, 0.75), arm: cuff(0.09) } };

/** La matière d'un métal, et la teinte qu'il y prend. */
export function lustre(items: Items, metal: Matter): { material: THREE.Material; kin?: unknown } {
  const of = metal.forged?.of;
  return of === 'de cuivre' ? { material: items.works.lingot } : of === 'de fer' ? { material: items.works.acier } : { material: items.works.alliage, kin: metalKin(of ?? '') };
}

/** Ses bijoux et son chapeau, chacun avec l'os qui le porte. */
export function bangles(fit: Girths, g: Garb, metal: Matter, items: Items): { bone: string; mesh: THREE.Mesh }[] {
  const out: { bone: string; mesh: THREE.Mesh }[] = [];
  if (g.jewel) {
    const { material, kin } = g.jewel === 'terre' ? { material: items.works.cuite, kin: undefined } : lustre(items, metal), forms = FORMS[g.jewel];
    for (const [i, r] of [fit.neck, fit.left, fit.right].slice(0, g.worn).entries()) {
      const mesh = new THREE.Mesh(i ? forms.arm : forms.neck, material), slack = i ? 0.004 : 0.006;
      if (kin) mesh.userData.kin = kin;
      // L'anneau est tracé pour un rayon de un : il prend le tour du membre, un peu large ; son épaisseur suit le plus petit côté.
      r.at.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.scale.multiply(v(r.wide + slack, Math.min(r.wide, r.deep), r.deep + slack));
      out.push({ bone: r.bone, mesh });
    }
  }
  if (g.hat) {
    const mesh = new THREE.Mesh(BRIM, items.looks.fougere.mat);
    fit.crown.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.scale.multiplyScalar(Math.max(1, (fit.hat + 0.006) / 0.118));
    mesh.castShadow = true;
    out.push({ bone: 'head', mesh });
  }
  for (const { mesh } of out) mesh.receiveShadow = true;
  return out;
}

/** Un outil en deux ou trois maillages au plus : un par matière. Façonné une fois par outil. */
const fused = new WeakMap<Matter, THREE.Mesh[]>();
function toolMesh(m: Matter, items: Items): THREE.Group {
  let parts = fused.get(m);
  if (!parts) {
    const by = new Map<string, THREE.Mesh[]>();
    for (const o of items.mesh(m).children as THREE.Mesh[]) {
      o.updateMatrix();
      const key = `${(o.material as THREE.Material).uuid}`;
      by.set(key, [...(by.get(key) ?? []), o]);
    }
    parts = [...by.values()].flatMap((list) => {
      if (list.length === 1) return list;
      const all = list.map((o) => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix)), keys = Object.keys(all[0].attributes).filter((k) => all.every((g) => g.attributes[k]));
      for (const g of all) for (const k of Object.keys(g.attributes)) if (!keys.includes(k)) g.deleteAttribute(k);
      const g = mergeGeometries(all) as THREE.BufferGeometry | null, one = g && new THREE.Mesh(g, list[0].material);
      if (one) one.userData = { ...list[0].userData };
      return one ? [one] : list;
    });
    fused.set(m, parts);
  }
  const g = new THREE.Group();
  for (const p of parts) {
    const o = p.clone();
    // `clone()` recopie les données par écrit : la teinte doit rester celle que le shader sait lire.
    o.userData = p.userData;
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  }
  return g;
}
const reachOf = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g);

/** Dans la main droite : le manche en travers de la paume, le fer devant, le tranchant vers ce que l'on frappe. Une hampe se tient debout. */
export function stowed(m: Matter, items: Items): THREE.Group {
  const g = toolMesh(m, items), box = reachOf(g), long = box.max.x - box.min.x, hand = new THREE.Group();
  hand.add(g);
  if (long > 1.5) {
    hand.scale.setScalar(0.9);
    hand.userData.shaft = [box.min.x, box.max.x];
  } else {
    // On tient le manche par le bas.
    g.position.x = -box.min.x - Math.min(0.2, long * 0.3);
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(0, 0, 1), v(0, -1, 0), v(1, 0, 0)));
  }
  hand.position.set(0.03, -0.085, 0.015);
  return hand;
}

const UP = new THREE.Quaternion().setFromAxisAngle(v(0, 0, 1), Math.PI / 2), at = v(), held = new THREE.Quaternion(), spin = new THREE.Quaternion();
/** Une hampe reste droite, quoi que fasse le bras : le talon au sol à l'arrêt, un peu levé en marchant. */
export function planted(hand: THREE.Object3D, ground: number, yaw: number, walking: number): void {
  const shaft = hand.userData.shaft as [number, number] | undefined, wrist = hand.parent;
  if (!shaft || !wrist) return;
  wrist.updateWorldMatrix(true, false);
  wrist.getWorldQuaternion(held).invert();
  hand.quaternion.copy(held.multiply(spin.setFromAxisAngle(at.set(0, 1, 0), yaw)).multiply(UP));
  const high = (hand.getWorldPosition(at).y - ground - 0.12 * walking) / hand.scale.x, long = shaft[1] - shaft[0];
  // La main ne quitte pas le bois.
  hand.children[0].position.x = -shaft[0] - Math.min(Math.max(high, long * 0.3), long * 0.75);
}

/** Rangé : à la hanche, ou en travers du dos s'il est trop long. */
export function strapped(fit: Girths, m: Matter, items: Items): [bone: string, THREE.Object3D] {
  const g = toolMesh(m, items), box = reachOf(g), long = box.max.x - box.min.x, on = new THREE.Group(), holder = new THREE.Group();
  holder.add(g);
  on.add(holder);
  if (long > 0.88) {
    g.position.x = -(box.min.x + box.max.x) / 2;
    holder.rotation.set(0, 0, 1.15);
    holder.scale.setScalar(Math.min(1, 1.45 / long));
    fit.back.decompose(on.position, on.quaternion, on.scale);
    return ['spine01', on];
  }
  // Le fer en haut, passé dans la ceinture ; un couteau y pend la pointe en bas.
  const short = long < 0.5;
  g.position.x = short ? 0 : -box.max.x + 0.1;
  // Le tranchant regarde derrière, à plat contre la hanche.
  holder.rotation.set(0, short ? -1.4 : -1.25, short ? -Math.PI / 2 - 0.15 : Math.PI / 2 + 0.12);
  fit.hip.decompose(on.position, on.quaternion, on.scale);
  return ['root', on];
}
