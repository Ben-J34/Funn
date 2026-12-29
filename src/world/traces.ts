import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, cos, float, int, mix, positionGeometry, positionWorld, sin, smoothstep, texture, time, uv, varying, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { FALLEN, STONES } from '../survival/stones';
import { hue, seatState } from './awake';
import { HEARTH, RUINS } from './grande';
import type { Items } from './items';
import { windDir, windForce } from './gusts';
import { rockMaterial } from './materials';
import { moved, rod, type Solid } from './solids';
import { rockGeometry } from './rocks';
import { daylight } from './sky';
import { heightAt } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/**
 * Ce que d'autres ont laissé sur la grande île : les pierres dressées, le foyer encore tiède et sa fumée.
 * Des maillages fusionnés, un appel de dessin par matière.
 */
/** Là où rien ne pousse : le foyer, le cercle, et la plage d'arrivée, d'où l'on doit voir la fumée. */
export const CLEARED = [{ x: 5, z: 58, radius: 11 }, { ...HEARTH, radius: 8 }, { x: RUINS.x, z: RUINS.z, radius: RUINS.radius }];

/** Où se dresse chaque pierre du cercle. */
export const SEATS = Array.from({ length: STONES }, (_, i) => {
  const a = (i / STONES) * Math.PI * 2 + 0.3;
  return { a, x: RUINS.x + Math.sin(a) * 7.4 + (i === FALLEN ? 0.6 : 0), z: RUINS.z + Math.cos(a) * 7.4 };
});

/** Une pierre levée, gravée d'un côté. `seat` : son rang parmi les états de `awake.ts`. */
export function runestone(x: number, z: number, wide: number, tall: number, seed: number, seat: number, tilt: THREE.Euler, inward: number, sink: number): THREE.BufferGeometry {
  const g = rockGeometry(seed, 14).scale(wide, tall, wide * 0.52), p = g.attributes.position, n = g.attributes.normal, rune = new Float32Array(p.count * 3);
  // La gravure se lit dans le repère de la pierre : en travers, en hauteur, et de face seulement.
  for (let i = 0; i < p.count; i++) rune.set([p.getX(i) / wide, (p.getY(i) - tall * 0.3) / wide, smoothwise(n.getZ(i))], i * 3);
  g.setAttribute('rune', new THREE.BufferAttribute(rune, 3));
  g.setAttribute('seat', new THREE.BufferAttribute(new Float32Array(p.count).fill(seat), 1));
  return g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(tilt)).rotateY(inward).translate(x, heightAt(x, z) + tall * (1 - sink), z);
}

/** Cercle de pierres levées, gravées du côté du centre ; l'une est tombée. */
function stones(): THREE.BufferGeometry {
  const rand = rng(515), parts: THREE.BufferGeometry[] = [];
  const raise = (x: number, z: number, wide: number, tall: number, seed: number, tilt: THREE.Euler, inward: number, sink: number) => {
    // Son rang dans le cercle ; la dalle vient en dernier.
    parts.push(runestone(x, z, wide, tall, seed, parts.length, tilt, inward, sink));
  };
  for (const [i, { a, x, z }] of SEATS.entries()) {
    const tall = 1.45 + rand() * 0.7, wide = 0.62 + rand() * 0.22;
    if (i === FALLEN) raise(x, z, wide, tall, 200 + i, new THREE.Euler(-1.42, 0, 0.1), a + 0.5, 0.86);
    else raise(x, z, wide, tall, 200 + i, new THREE.Euler((rand() - 0.5) * 0.16, 0, (rand() - 0.5) * 0.14), a + Math.PI, 0.28);
  }
  // La dalle du milieu, gravée sur le dessus.
  raise(RUINS.x, RUINS.z, 1.15, 1.15, 230, new THREE.Euler(-Math.PI / 2, 0, 0), 0.4, 0.78);
  return mergeGeometries(parts);
}

const smoothwise = (v: number) => Math.min(1, Math.max(0, (v - 0.35) * 2.2));

/** La roche des falaises, creusée de cercles où passe le pouls de l'algue. */
export function runeMaterial(tex: Textures): THREE.MeshStandardNodeMaterial {
  const m = rockMaterial(tex), rune: N = attribute('rune', 'vec3'), r: N = rune.xy.length(), worn: N = (texture(tex.noise, rune.xy.mul(0.21).add((positionWorld as N).xz.mul(0.02))) as N).g;
  // Trois cercles, puis un trait qui descend vers le sol.
  const ring: N = smoothstep(0.62, 0.92, cos(r.mul(33))).mul(smoothstep(0.62, 0.56, r)).mul(smoothstep(0.06, 0.1, r));
  const line: N = smoothstep(0.045, 0.02, rune.x.abs()).mul(smoothstep(-0.5, -0.58, rune.y));
  const carved: N = ring.max(line).mul(rune.z).mul(smoothstep(0.3, 0.5, worn)).toVar();
  // Éclat, accord et constance de cette pierre-ci : elle bat quand elle appelle, brûle droit quand elle est comblée.
  const own: N = (varying(seatState.element(int((attribute('seat', 'float') as N).add(0.5)))) as N).toVar();
  const beat: N = mix(sin(time.mul(1.9).sub(r.mul(3))).mul(0.5).add(0.5).pow(3), float(0.85), own.z.max(own.y.mul(0.8)));
  m.colorNode = (m.colorNode as N).mul(carved.mul(-0.75).add(1));
  // De jour, on la devine ; de nuit, on ne voit qu'elle.
  const lit: N = mix(hue, vec3(1, 0.52, 0.14), own.y.mul(0.9)).mul(own.y.mul(0.45).add(own.x));
  m.emissiveNode = lit.mul(carved).mul(beat.mul(0.9).add(0.1)).mul(mix(float(1.5), own.y.mul(0.5).add(0.3), daylight.clamp(0, 1)));
  return m;
}

/** Une colonne de fumée qui se voit de toute l'île : un ruban tourné vers l'œil, que le vent couche peu à peu. `much` : une montagne qui fume, large et rougie par-dessous. */
export function plume(tex: Textures, foot: THREE.Vector3, TALL: number, much: N | null = null): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1, 1, 26).translate(0, 0.5, 0);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide });
  const t: N = (positionGeometry as N).y, broad = much ? 3.2 : 1;
  m.positionNode = Fn(() => {
    const drift: N = t.pow(1.7).mul(windForce).mul(9), sway: N = sin(t.mul(7).sub(time.mul(0.35))).mul(t).mul(1.1);
    const at: N = vec3(drift.mul(windDir.x).add(sway), t.mul(TALL), drift.mul(windDir.y).add(sway.mul(0.5))).add(vec3(foot.x, foot.y, foot.z)).toVar();
    const to: N = (cameraPosition as N).sub(at), side: N = vec3(to.z, 0, to.x.negate()).normalize();
    return at.add(side.mul((positionGeometry as N).x.mul(t.pow(0.75).mul(7.5).add(0.45).mul(broad))));
  })() as N;
  const p: N = uv(), rise: N = time.mul(0.045), wide: N = p.y.mul(1.5).add(0.25);
  const puff: N = (texture(tex.noise, vec2(p.x.mul(wide).mul(0.32), p.y.mul(1.6).sub(rise))) as N).r.mul(0.6).add((texture(tex.noise, vec2(p.x.mul(wide).mul(0.8).add(0.3), p.y.mul(3.7).sub(rise.mul(1.7)))) as N).g.mul(0.4));
  const edge: N = smoothstep(1, 0.15, p.x.sub(0.5).abs().mul(2));
  const grey: N = mix(vec3(0.34, 0.35, 0.37), vec3(0.5, 0.52, 0.55), p.y).mul(daylight.mul(much ? 0.5 : 0.75).add(0.05));
  m.colorNode = much ? grey.add(vec3(0.9, 0.24, 0.05).mul(smoothstep(0.35, 0, p.y)).mul(much).mul(float(1.1).sub(daylight.min(1).mul(0.85)))) : grey;
  m.opacityNode = smoothstep(0.34, 0.66, puff.add(edge.mul(0.24)).sub(p.y.mul(0.12))).mul(edge).mul(smoothstep(0, 0.03, p.y)).mul(smoothstep(1, 0.45, p.y)).mul(much ? much.mul(0.8) : 0.62) as N;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.layers.set(DETAIL);
  return mesh;
}

/** Séchoirs et bûches, autour du foyer : place et orientation. */
export const RACKS: [number, number, number][] = [[3, -1.4, 0.5], [3.6, 1.6, 0.2]], LOGS: [number, number, number][] = [[-1.7, 1.1, 0.7], [-0.5, -2, -0.3]];
/** La pierre plate où l'on dépose ce que l'on offre. */
export const SLAB = { x: HEARTH.x + 0.5, z: HEARTH.z + 2.3, high: 0.13 };
/** Ce que l'on contourne en marchant : segments (deux bouts) et épaisseur. */
export const FURNITURE = [
  ...RACKS.map((r) => [...r, 1.05, 0.5]), ...LOGS.map((l) => [...l, 0.75, 0.36]), [0, 0, 0, 0, 0.95], [SLAB.x - HEARTH.x, SLAB.z - HEARTH.z, 0, 0, 0.42], [-3.7, -2.4, 0, 0, 1.7],
].map(([x, z, yaw, half, thick]) => ({ ax: HEARTH.x + x - Math.cos(yaw) * half, az: HEARTH.z + z + Math.sin(yaw) * half, bx: HEARTH.x + x + Math.cos(yaw) * half, bz: HEARTH.z + z - Math.sin(yaw) * half, thick }));

/** Ce qu'un objet lancé heurte autour du foyer : montants et traverses des séchoirs, bûches, pierre plate. */
export function hearthSolids(): Solid[] {
  const base = (x: number, z: number) => heightAt(HEARTH.x + x, HEARTH.z + z), at = (s: Solid, [x, z, yaw]: [number, number, number]) => moved(s, HEARTH.x + x, base(x, z), HEARTH.z + z, yaw);
  return [
    ...RACKS.flatMap((r) => [rod([-1.1, 1.5, 0], [1.1, 1.5, 0], 0.03), ...[-1, 1].flatMap((e) => [-1, 1].map((k) => rod([e * 0.95, 0, k * -0.27], [e * 0.95, 1.6, k * 0.27], 0.03)))].map((s) => at(s, r))),
    ...LOGS.map((l) => at(rod([-0.75, 0.1, 0], [0.75, 0.1, 0], 0.15), l)),
  ];
}

/** Le campement au bord de la plaine : quelqu'un s'y tenait il y a une heure. */
function hearth(items: Items, group: THREE.Group, collider: THREE.Mesh[]): void {
  const { looks } = items, rand = rng(606), { x: X, z: Z } = HEARTH;
  const put = (g: THREE.BufferGeometry, x: number, z: number, yaw = 0, up = 0) => g.rotateY(yaw).translate(X + x, heightAt(X + x, Z + z) + up, Z + z);
  const pole = (long: number, thick: number) => {
    const g = new THREE.CylinderGeometry(thick * 0.8, thick, long, 7, 3);
    for (let i = 0, t = g.attributes.uv; i < t.count; i++) t.setXY(i, t.getX(i), t.getY(i) * long);
    return g;
  };
  // Deux séchoirs en travers du vent, deux bûches pour s'asseoir.
  const wood: THREE.BufferGeometry[] = [];
  const rack = (x: number, z: number, yaw: number) => {
    for (const end of [-1, 1]) for (const lean of [-1, 1]) wood.push(put(pole(1.75, 0.028).rotateX(lean * 0.32).translate(end * 0.95, 0.8, 0), x, z, yaw));
    wood.push(put(pole(2.2, 0.024).rotateZ(Math.PI / 2).translate(0, 1.5, 0), x, z, yaw));
  };
  for (const [x, z, yaw] of RACKS) rack(x, z, yaw);
  for (const [x, z, yaw] of LOGS) wood.push(put(pole(1.5, 0.15).rotateZ(Math.PI / 2).translate(0, 0.1, 0), x, z, yaw));
  const frame = new THREE.Mesh(mergeGeometries(wood.map((g) => { g.deleteAttribute('uv1'); return g.index ? g.toNonIndexed() : g; })), looks.bois.mat);

  const ring = new THREE.Mesh(mergeGeometries(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * 6.283, s = 0.15 + rand() * 0.07;
    return put(rockGeometry(40 + (i % 4), 5).scale(s * 1.2, s * 0.8, s), Math.cos(a) * 0.62, Math.sin(a) * 0.62, rand() * 6, 0.05);
  })), rockMaterial(items.tex));
  const slab = new THREE.Mesh(put(rockGeometry(43, 7).scale(0.46, SLAB.high * 0.9, 0.36), SLAB.x - X, SLAB.z - Z, 0.4, 0.02), rockMaterial(items.tex));
  const fish = new THREE.Mesh(mergeGeometries(RACKS.flatMap(([x, z, yaw], k) => Array.from({ length: 6 - k * 2 }, (_, i) =>
    put(looks.poisson.geo.clone().rotateX(-1.35).rotateZ(Math.PI / 2).rotateY(i * 0.4).translate((i - 2.5 + k) * 0.3, 1.28, 0), x, z, yaw)))), looks.poisson.mat);
  for (const m of [frame, ring, fish, slab]) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  collider.push(frame, ring);
}

export function createTraces(items: Items, tex: Textures): { group: THREE.Group; collider: THREE.Mesh[] } {
  const group = new THREE.Group(), collider: THREE.Mesh[] = [];
  const circle = new THREE.Mesh(stones(), runeMaterial(tex));
  circle.castShadow = circle.receiveShadow = true;
  collider.push(circle);
  group.add(circle, plume(tex, new THREE.Vector3(HEARTH.x, heightAt(HEARTH.x, HEARTH.z) + 0.5, HEARTH.z), 46));
  hearth(items, group, collider);
  return { group, collider };
}
