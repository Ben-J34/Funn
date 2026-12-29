import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import type { BaseId, Matter } from '../craft/matter';
import { Sculpt } from './foliage';
import { kinOf, type Items } from './items';
import { heightAt } from './terrain';

/** Une parcelle : sillons ouverts à la houe, et ce qui y pousse. */
const WIDE = 1.9, DEEP = 1.5, ROWS = 3;
/** Pieds plantés, en (x, z) locaux, sur la crête des sillons. */
const FEET: [number, number][] = [[-0.62, -0.5], [0.05, -0.47], [0.66, -0.52], [-0.34, 0.02], [0.4, -0.02], [-0.65, 0.5], [0, 0.48], [0.62, 0.52]];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const ridge = (z: number) => 0.042 * Math.cos((z / DEEP) * ROWS * Math.PI * 2);

/** Ce qui grimpe, ce qui fait racine, ce qui buissonne : cela se lit dans la matière, comme le reste. */
const HABITS: Record<'liane' | 'racine' | 'buisson' | 'gerbe', () => THREE.BufferGeometry> = {
  liane: () => {
    const s = new Sculpt(v(0, 0.2, 0)), rand = rng(12), turn = (t: number, r = 0.045) => v(Math.cos(t * 17) * r, t * 1.05, Math.sin(t * 17) * r);
    s.tube([v(0, -0.1, 0), v(0.01, 0.5, 0.01), v(0, 1.05, 0)], () => 0.013, 6, 0.6);
    s.tube(Array.from({ length: 30 }, (_, i) => turn(i / 29)), (t) => 0.011 - 0.006 * t, 5, 2);
    for (let i = 0; i < 13; i++) {
      const t = 0.12 + (i / 13) * 0.86, a = t * 17 + 0.4;
      s.frond({ at: turn(t), dir: v(Math.cos(a), 0.45, Math.sin(a)), long: 0.17 + rand() * 0.07, wide: 0.12, cell: 'feuille', steps: 3, droop: 1.1, fold: 0.2, shade: [0.6, 1], flex: [0.1, 0.6] });
    }
    return s.build();
  },
  racine: () => {
    const s = new Sculpt(v(0, 0.05, 0)), rand = rng(21);
    s.tube([v(0, -0.1, 0), v(0.015, 0.45, 0), v(0, 0.85, 0.01)], () => 0.012, 6, 0.6);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, up = 0.06 + (i / 11) * 0.74, out = v(Math.cos(a), 0.25, Math.sin(a)), at = v(0.012, up, 0), tip = at.clone().addScaledVector(out, 0.1 + 0.05 * rand());
      s.tube([at, tip], () => 0.005, 4, 2, (t) => t * 0.3);
      s.frond({ at: tip, dir: out.clone().setY(0.1), long: 0.23 - 0.08 * (i / 11) + rand() * 0.05, wide: 0.2 - 0.06 * (i / 11), cell: 'feuille', steps: 4, droop: 1.2, fold: 0.24, shade: [0.55, 1], flex: [0.3, 0.8] });
    }
    return s.build();
  },
  buisson: () => {
    const s = new Sculpt(v(0, -0.1, 0)), rand = rng(33);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, lean = 0.25 + 0.55 * (i / 9), dir = v(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(), tip = dir.clone().multiplyScalar(0.2 + rand() * 0.1);
      s.tube([v(0, -0.05, 0), tip.clone().multiplyScalar(0.6), tip], (t) => 0.009 - 0.004 * t, 4, 0.3, (t) => t * 0.2);
      s.frond({ at: tip.clone().multiplyScalar(0.45), dir, long: 0.34 + rand() * 0.1, wide: 0.3, cell: 'bouquet', steps: 2, droop: 0.5, shade: [0.45, 1], flex: [0.1, 0.7] });
    }
    return s.build();
  },
  gerbe: () => {
    const s = new Sculpt(v(0, 0.1, 0)), rand = rng(47);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, lean = 0.08 + 0.2 * (i / 9), out = v(Math.cos(a), 0, Math.sin(a)), tall = 0.62 + rand() * 0.22, at = (t: number) => out.clone().multiplyScalar(0.02 + lean * t * t * 0.7).setY(t * tall);
      s.tube([at(-0.08), at(0.35), at(0.7), at(1)], (t) => 0.0055 - 0.002 * t, 4, 2, (t) => t);
      s.frond({ at: at(0.18 + 0.2 * rand()), dir: out.clone().setY(1.2), long: 0.34 + rand() * 0.14, wide: 0.035, cell: 'feuille', steps: 4, droop: 1.3, shade: [0.55, 1], flex: [0.2, 0.9] });
    }
    return s.build();
  },
};
const grown = new Map<string, THREE.BufferGeometry>();
/** Une plante, pour compiler sa matière avant l'entrée en jeu. */
export const sprig = (): THREE.BufferGeometry => HABITS.buisson();

/** Sol retourné, qui épouse la pente ; ses bords plongent dans l'herbe. */
function furrows(x: number, z: number, yaw: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(WIDE, DEEP, 38, 36).rotateX(-Math.PI / 2), p = g.attributes.position, c = Math.cos(yaw), n = Math.sin(yaw), base = heightAt(x, z);
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i), b = p.getZ(i), edge = Math.min((WIDE / 2 - Math.abs(a)) / 0.16, (DEEP / 2 - Math.abs(b)) / 0.13, 1);
    const clod = 0.016 * Math.sin(a * 23 + b * 9) + 0.013 * Math.sin(a * 41 - b * 37) + 0.01 * Math.sin(b * 61 + a * 13);
    const wx = a + 0.05 * Math.sin(b * 9 + 1) * (1 - edge), wz = b + 0.05 * Math.sin(a * 8) * (1 - edge);
    p.setXYZ(i, wx, heightAt(x + wx * c + wz * n, z - wx * n + wz * c) - base + 0.075 + ridge(b) * edge + clod * edge - 0.16 * (1 - edge), wz);
  }
  g.computeVertexNormals();
  return g;
}

/** Dessine une parcelle. `g` : croissance, de 0 à 1 ; `wet` : la terre a bu. Chaque géométrie est à nous, à effacer ensuite. */
export function plotGroup(items: Items, at: { x: number; z: number; yaw: number }, crop: Matter | null, g: number, wet: boolean): THREE.Group {
  const group = new THREE.Group(), c = Math.cos(at.yaw), n = Math.sin(at.yaw), base = heightAt(at.x, at.z);
  const kin = crop && kinOf(crop);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    if (kin) m.userData.kin = kin;
    m.userData.own = true;
    group.add(m);
  };
  add(furrows(at.x, at.z, at.yaw), wet ? items.works.boue : items.works.terre);
  if (!crop) return group;
  const id = Object.keys(crop.content)[0] as BaseId, look = items.looks[id], { souplesse, durete, instabilite } = crop.props;
  const rand = rng(Math.round(at.x * 31 + at.z * 17)), size = 0.14 + 0.86 * g;
  const row = (geo: THREE.BufferGeometry, scale: number, up: number, spread = 0) => mergeGeometries(FEET.map(([x, z]) => {
    const px = x + (rand() - 0.5) * 0.08 + spread, pz = z + (rand() - 0.5) * 0.08, k = scale * (0.85 + rand() * 0.3);
    return geo.clone().scale(k, k, k).rotateY(rand() * 6.28).translate(px, heightAt(at.x + px * c + pz * n, at.z - px * n + pz * c) - base + 0.08 + up * k, pz);
  }));
  // Ce qui bat dans l'ombre pousse tel quel : pas de feuille, seulement lui.
  if (instabilite > 0.5) {
    add(row(look.geo, 0.2 + 0.75 * g, 0), look.mat);
    return group;
  }
  const habit = souplesse >= 0.7 ? 'liane' : crop.props.inflammabilite > 0.2 && souplesse < 0.4 ? 'gerbe' : durete >= 0.2 ? 'racine' : 'buisson';
  if (!grown.has(habit)) grown.set(habit, HABITS[habit]());
  add(row(grown.get(habit)!, size * (habit === 'buisson' ? 1.15 : 1), 0), items.works.pousse);
  // Les épis se dressent dès qu'ils se forment ; le reste se montre mûr.
  if (habit === 'gerbe') {
    if (g > 0.6) add(row(look.geo.clone().rotateZ(Math.PI / 2), 0.4 + 0.9 * (g - 0.6), 0.62), look.mat);
  } else if (g >= 1) add(row(look.geo, habit === 'buisson' ? 0.9 : habit === 'racine' ? 0.72 : 0.42, habit === 'buisson' ? 0.24 : -0.01, habit === 'buisson' ? 0 : 0.12), look.mat);
  return group;
}
