import * as THREE from 'three/webgpu';
import { Plots } from './plots';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cameraPosition, dFdx, dFdy, mix, modelViewMatrix, normalGeometry, normalWorldGeometry, positionGeometry, positionView, positionWorld, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { rng } from '../core/noise';
import { isle } from './isle';
import { filtered, gain } from './materials';
import { scanMaterial, type Models } from './models';
import { paintedLog } from './painted';
import { heightAt, jungle, slopeAt } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';

/** Bois mort de la jungle : grands troncs couchés, bûches et souches, gagnés par la mousse. On s'y cogne, on ne les ramasse pas. */
export type Wreckage = 'chablis' | 'tronc' | 'souche' | 'chicot';
export interface Fallen { kind: Wreckage; x: number; z: number; yaw: number; size: number }

/** Demi-longueur et demi-largeur au sol, taille 1. Le modèle s'allonge selon x. */
export const REACH: Record<Wreckage, [number, number]> = { chablis: [2, 0.42], tronc: [1.5, 0.15], souche: [0.62, 0.62], chicot: [0.62, 0.62] };
/** Combien il y en a sur la première île, et enfoncement dans la terre. */
const MANY: Record<Wreckage, [number, number]> = { chablis: [15, 0.12], souche: [13, 0.08], chicot: [12, 0.07], tronc: [20, 0.04] };

/** Points du sol que couvre un morceau, un tous les soixante centimètres. */
export function footprint({ kind, x, z, yaw, size }: Fallen): { x: number; z: number; radius: number }[] {
  const [long, wide] = REACH[kind], radius = wide * size, half = Math.max(0, long * size - radius), n = Math.ceil(half / 0.3);
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = n ? (i / n) * 2 * half - half : 0;
    return { x: x + Math.cos(yaw) * s, z: z - Math.sin(yaw) * s, radius };
  });
}

interface Round { x: number; z: number; radius: number }
/** Toujours les mêmes, dans l'ombre des grands arbres ; `taken` : troncs, rochers, ouvrages et lieux des habitants. */
export function fallenWood(taken: readonly Round[]): Fallen[] {
  const rand = rng(515), out: Fallen[] = [], feet: Round[] = [], wide = isle.id === 'grande' ? 2.3 : 1;
  for (const kind of Object.keys(MANY) as Wreckage[]) {
    for (let i = 0, tries = 0; i < MANY[kind][0] * wide && tries < 6000; tries++) {
      const f: Fallen = { kind, x: (rand() - 0.5) * 2 * isle.reach, z: (rand() - 0.5) * 2 * isle.reach, yaw: rand() * 6.283, size: (kind === 'chablis' ? 1.05 : 0.8) + rand() * 0.45 }, h = heightAt(f.x, f.z);
      if (h < 2 || jungle(f.x, f.z, h) < 0.5 || slopeAt(f.x, f.z) > 0.42) continue;
      const mine = footprint(f);
      // Il repose sur toute sa longueur, et l'on passe toujours entre lui et ce qui l'entoure.
      if (mine.some((p) => Math.abs(heightAt(p.x, p.z) - h) > 0.25 + 0.4 * Math.hypot(p.x - f.x, p.z - f.z))) continue;
      if (mine.some((p) => taken.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < t.radius + p.radius + 0.75) || feet.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < t.radius + p.radius + 1.6))) continue;
      out.push(f);
      feet.push(...mine);
      i++;
    }
  }
  return out;
}

export interface Deadwood {
  /** Un grand tronc de plus, à coucher où l'on veut ; null sans son modèle. */
  log: THREE.Mesh | null;
  pieces: { mesh: THREE.Mesh; radius: number }[];
  /** Forme allégée, à fondre dans celle des rochers. */
  solid: THREE.BufferGeometry[];
  /** Cercles couverts au sol : rien n'y pousse, personne n'y passe. */
  feet: Round[];
  near(x: number, z: number, reach: number): boolean;
}

const up = new THREE.Vector3(0, 1, 0);

/**
 * La photo d'un tronc scanné s'étale sur quatre mètres : de près, elle est floue. On pose dessus les fibres d'une vraie écorce, dans le sens
 * du bois (`lying` : couché selon x, sinon debout), projetées de deux côtés ;
 * au bout, où elles s'étireraient, on les regarde de face. Rend la couleur, et ajoute le relief à la matière.
 */
function fibrous(m: THREE.MeshStandardNodeMaterial, tex: Textures, lying: boolean): N {
  const q: N = positionGeometry, face: N = (normalGeometry as N).abs(), long: N = lying ? q.x : q.y;
  const spread = (across: N): N => vec2(across.mul(0.95), long.mul(0.8)).add(0.37);
  const first: N = spread(q.z), second: N = spread(lying ? q.y : q.x), side: N = lying ? face.y : face.x, other: N = face.z;
  const share: N = smoothstep(0.35, 0.65, other.div(side.add(other).max(0.01))).toVar();
  const end: N = smoothstep(0.6, 0.85, lying ? face.x : face.y).toVar(), cut: N = (lying ? vec2(q.z, q.y) : vec2(q.x, q.z)).mul(1.3);
  const read = (from: THREE.DataArrayTexture): N => mix(mix((texture(from, first) as N).depth(0), (texture(from, second) as N).depth(0), share), (texture(from, cut) as N).depth(0), end);
  // De près, les mêmes fibres une seconde fois, plus fines : la photo étalée n'en dirait plus rien.
  const close: N = smoothstep(7, 2, positionWorld.distance(cameraPosition)), tight: N = mix(first, second, share).mul(3.7).add(0.19);
  const fine: N = gain((texture(tex.bark, tight) as N).depth(0).rgb).pow(1.3);
  const shot: N = gain(read(tex.bark).rgb).mul(mix(vec3(1), fine, close.mul(end.oneMinus()).mul(0.75))).toVar();
  // Sans relief (mobile), les fibres se marquent davantage dans la couleur.
  const bare: N = (m.colorNode as N).mul(shot.pow(tex.rich ? 1.25 : 2.1));
  if (!tex.rich) {
    // Sur mobile, pas de carte de relief : la pente se déduit des fibres elles-mêmes, sans lecture de plus.
    const h: N = shot.g.mul(0.012).toVar(), dx: N = dFdx(positionView), dy: N = dFdy(positionView), n: N = m.normalNode as N, r1: N = dy.cross(n), r2: N = n.cross(dx), det: N = dx.dot(r1);
    const push: N = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(det.sign()).div(det.abs().max(1e-7));
    m.normalNode = n.sub(push.div(push.length().max(1)).mul(close)).normalize();
    return bare;
  }
  const rind: N = read(tex.rind).toVar(), n: N = m.normalNode as N;
  const along: N = (modelViewMatrix as N).mul(vec4(...(lying ? [1, 0, 0] : [0, 1, 0]) as [number, number, number], 0)).xyz.normalize(), across: N = n.cross(along);
  const bump: N = rind.xy.sub(0.5).mul(2.8);
  // Sur la coupe, l'axe du bois sort de la surface : il n'y donne plus de pente.
  m.normalNode = n.add(across.mul(bump.x).add(along.mul(bump.y)).mul(end.oneMinus())).normalize();
  return bare.mul(smoothstep(0.12, 0.62, rind.z).mul(0.85).add(0.28));
}

/** Fibres, puis mousse sur le dessus. */
function mossy(m: THREE.MeshStandardNodeMaterial, tex: Textures, lying: boolean): void {
  const p: N = positionWorld, bare: N = fibrous(m, tex, lying);
  const patch: N = (texture(tex.noise, p.xz.mul(0.23).add(p.y.mul(0.19))) as N).g, blade: N = (texture(tex.noise, p.xz.mul(1.9).add(p.y)) as N).g;
  const moss: N = smoothstep(0.62, 0.95, (normalWorldGeometry as N).y.mul(0.5).add(patch.mul(0.85)).add(blade.sub(0.5).mul(0.4))).mul(0.85);
  const tone: N = mix(bare, mix(vec3(0.05, 0.068, 0.018), vec3(0.135, 0.16, 0.042), blade), moss).toVar();
  m.colorNode = tone;
  m.emissiveNode = tone.mul(filtered).mul(0.5);
}

/** Couleurs : le grand tronc garde son bois roux, les autres tirent vers le gris de la terre. */
const TINT: Record<Wreckage, [number, number, number]> = { chablis: [1.5, 1.32, 1.12], tronc: [1.2, 1.08, 0.92], souche: [1.35, 1.2, 1], chicot: [1.35, 1.2, 1] };

export async function createDeadwood(tex: Textures, models: Models, spots: readonly Fallen[]): Promise<Deadwood> {
  const pieces: Deadwood['pieces'] = [], solid: THREE.BufferGeometry[] = [], feet: Round[] = [];
  let log: THREE.Mesh | null = null;
  const kinds = (Object.keys(REACH) as Wreckage[]).filter((k) => models[k]);
  if (kinds.length) {
    const tool = (await import('meshoptimizer/simplifier')).MeshoptSimplifier;
    await tool.ready;
    for (const kind of kinds) {
      const model = models[kind]!, lying = kind === 'chablis' || kind === 'tronc', m = tex.paint ? paintedLog(tex, lying) : scanMaterial(model, TINT[kind], 0.6, 0.95, 1, 2.2);
      if (!tex.paint) mossy(m, tex, lying);
      if (kind === 'chablis') log = new THREE.Mesh(model.geo, m);
      const from = model.geo, at = from.attributes.position.array as Float32Array, all = Uint32Array.from(from.index!.array);
      const [index] = tool.simplify(all, at, 3, 420, 0.2), light = new THREE.BufferGeometry(), used = [...new Set(index)], rank = new Map(used.map((v, i) => [v, i]));
      for (const name of ['position', 'normal']) {
        const a = from.attributes[name];
        light.setAttribute(name, new THREE.BufferAttribute(new Float32Array(used.flatMap((i) => [a.getX(i), a.getY(i), a.getZ(i)])), 3));
      }
      light.setIndex(Array.from(index, (i) => rank.get(i)!));
      for (const f of spots) {
        if (f.kind !== kind) continue;
        const e = Math.max(0.6, REACH[kind][0] * f.size * 0.7), n = new THREE.Vector3(heightAt(f.x - e, f.z) - heightAt(f.x + e, f.z), 2 * e, heightAt(f.x, f.z - e) - heightAt(f.x, f.z + e)).normalize();
        const mesh = new THREE.Mesh(from, m);
        mesh.position.set(f.x, heightAt(f.x, f.z) - MANY[kind][1] * f.size, f.z);
        mesh.quaternion.setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, f.yaw));
        mesh.scale.setScalar(f.size);
        mesh.updateMatrixWorld(true);
        mesh.castShadow = mesh.receiveShadow = true;
        pieces.push({ mesh, radius: REACH[kind][0] * f.size });
        solid.push(light.clone().applyMatrix4(mesh.matrixWorld));
        feet.push(...footprint(f));
      }
    }
  }
  const plots = new Plots(feet);
  return { log, pieces, solid, feet, near: (x, z, reach) => plots.near(x, z, reach) };
}

/** Rochers et bois mort ne font qu'un pour ce qui s'y cogne, s'y pose ou les contourne. */
export function harden(collider: THREE.Mesh, solid: readonly THREE.BufferGeometry[]): void {
  if (solid.length) collider.geometry = mergeGeometries([collider.geometry, ...solid]);
}
