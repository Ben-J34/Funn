import { plainKey } from '../craft/wear';
import * as THREE from 'three/webgpu';
import type { Foot } from './contact';
import { float, materialColor, materialEmissive, mix, normalMap, normalView, positionGeometry, positionWorld, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { isVariety, origin } from '../craft/breed';
import { BASES, type BaseId, type Matter, type Property } from '../craft/matter';
import { rng } from '../core/noise';
import { DETAIL } from '../core/renderer';
import { manner } from './drawn';
import { drape, gain, rockMaterial, sway, woodMaterial } from './materials';
import { rockGeometry } from './rocks';
import { fishMaterial, fishShapes } from './fishes';
import { model } from './hulls';
import { calm, heightAt, shoreZ, slopeAt } from './terrain';
import type { Trunk } from './forest';
import { TREES } from './plants';
import type { Face, Far } from '../survival/isles';
import { isle } from './isle';
import { heart } from './large';
import { HEARTH, LAGOON, MANGROVE, PLAIN, RUINS, VOLCANO, river } from './grande';
import { CHEESE, DOUGH, FARE, LOAF, SKIN_BAG, SKIN_TIES, BANDS, BOOTS, EYES, HANDLE, LACES, LANTERN, PANNIER, SHADE, TUBE, findLooks } from './finds';
import { seaAt } from './tide';
import { WRECK, WRECKED, deckAt } from './wreck';
import { scanMaterial, type Model, type Models } from './models';
import type { Photo, Textures } from './textures';
import type { N } from './tsl';
import { Herd } from './herd';
import { BELLOWS, BRICK, CAST, FILL, metalKin, MOULD, POT, workLooks, type Work } from './pottery';

export interface Pickup {
  matter: Matter;
  object: THREE.Object3D;
  home: THREE.Vector3;
  /** Décalage vertical en cours (lévitation), et taille (croissance). */
  lift: number;
  grow: number;
  /** Matière brute de l'île : revient plus tard, comme rapportée par la marée. */
  natural: boolean;
  /** Variété propre à l'île : elle revient telle quelle. */
  native?: boolean;
  /** Flotte sur les vagues, autour de l'épave. */
  afloat: boolean;
  /** Secondes avant retour ; 0 quand l'objet est là. */
  away: number;
  /** Trop loin pour projeter une ombre. */
  dim: boolean;
  /** Amené par un événement : ce nom le distingue, et l'on ne le retrouve qu'une fois. */
  tag?: string;
  /** Chute en cours : d'où il part, et avancée de 0 à 1. */
  fall: { from: THREE.Vector3; t: number; seconds: number } | null;
}

const RESPAWN = 75;
const REACH = 2.6;
const SIGHT = 34;
/** Au-delà, un objet posé ne projette plus d'ombre. */
const SHADED = 14;

type Look = { geo: THREE.BufferGeometry; mat: THREE.Material };

function tube(points: [number, number, number][], radius: number, segments = 14, sides = 6): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, radius, sides);
}

function buildLooks(tex: Textures, models: Models): Record<BaseId, Look> {
  const rand = rng(31);
  const wood = mergeGeometries([
    tube([[-0.42, 0.05, 0], [-0.15, 0.07, 0.05], [0.12, 0.05, -0.02], [0.44, 0.09, 0.04]], 0.04, 14, 7),
    tube([[0.05, 0.06, 0], [0.16, 0.14, 0.09], [0.22, 0.17, 0.2]], 0.02, 6, 5),
  ]);
  // Les fibres du bois suivent l'axe v : on tourne les UV des tubes.
  const wuv = wood.attributes.uv;
  for (let i = 0; i < wuv.count; i++) wuv.setXY(i, wuv.getY(i) * 0.7, wuv.getX(i) * 1.6);
  // Liane : un écheveau souple, dont un brin s'échappe.
  const loops: [number, number, number][] = [];
  for (let i = 0; i <= 34; i++) {
    const a = i * 0.62, r = 0.17 + 0.04 * Math.sin(i * 1.7);
    loops.push([Math.cos(a) * r, 0.03 + i * 0.0035 + 0.018 * Math.sin(i * 2.3), Math.sin(a) * r * 0.8]);
  }
  loops.push([0.34, 0.03, 0.1], [0.5, 0.02, 0.02]);
  const ribbons = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.PlaneGeometry(0.05, 0.42, 2, 9);
    const p = g.attributes.position, a = (i / 9) * 6.28 + rand(), droop = 0.16 + rand() * 0.18;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / 0.42 + 0.5, w = p.getX(k) * (1 - t * 0.6), wave = Math.sin(t * 9 + i) * 0.018;
      p.setXYZ(k, Math.cos(a) * droop * t * 1.5 - Math.sin(a) * w, 0.02 + 0.24 * Math.sin(t * 2.5) + wave, Math.sin(a) * droop * t * 1.5 + Math.cos(a) * w);
    }
    g.computeVertexNormals();
    return g;
  });

  const vine = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
  vine.colorNode = mix(vec3(0.07, 0.1, 0.025), vec3(0.2, 0.2, 0.07), (texture(tex.noise, uv().mul(3)) as N).g);

  const weed = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.18, side: THREE.DoubleSide });
  const height: N = (positionGeometry as N).y.div(0.26);
  const phase: N = (positionWorld as N).x.add((positionWorld as N).z).mul(1.3);
  weed.colorNode = mix(vec3(0.05, 0.03, 0.07), vec3(0.09, 0.2, 0.17), height);
  // Un pouls lent, trop régulier pour être naturel.
  const pulse: N = sin(time.mul(1.9).add(phase).add(height.mul(-2.5))).mul(0.5).add(0.5).pow(3);
  weed.emissiveNode = vec3(0.08, 0.75, 0.6).mul(pulse.mul(1.1).add(0.12)).mul(height);
  weed.positionNode = sway(height, 0.05, float(0.4));

  // Toile : un lambeau plissé.
  const cloth = new THREE.PlaneGeometry(0.62, 0.46, 14, 10).rotateX(-Math.PI / 2);
  const cp = cloth.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), z = cp.getZ(i);
    cp.setY(i, 0.05 + 0.035 * Math.sin(x * 17 + z * 6) + 0.025 * Math.sin(z * 23 - x * 5));
    cp.setX(i, x + 0.03 * Math.sin(z * 19));
  }
  cloth.computeVertexNormals();
  const sail = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  // Vraie trame de lin, salie par grandes taches ; des coordonnées en mètres, pour tout morceau de toile.
  const weave: N = drape().mul(2.6).toVar();
  sail.colorNode = mix(vec3(0.27, 0.24, 0.185), vec3(0.47, 0.43, 0.345), (texture(tex.noise, weave.mul(0.12)) as N).r).mul(gain((texture(tex.photo.lin.c, weave) as N).rgb));
  sail.normalNode = normalMap(vec3((texture(tex.photo.lin.d, weave) as N).xy, 1), vec2(1.2));

  // Cuivre : feuilles de doublage arrachées, tordues, mangées de vert-de-gris.
  const sheets = mergeGeometries([0, 1, 2].map((k) => {
    const g = new THREE.BoxGeometry(0.34, 0.012, 0.2, 12, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.05 * Math.sin(p.getX(i) * 9 + k * 2) + k * 0.03 + 0.05);
    g.computeVertexNormals();
    return g.rotateY(k * 0.8);
  }));
  const copper = new THREE.MeshStandardNodeMaterial({ metalness: 0.75, roughness: 0.42 });
  // Le vert-de-gris n'est plus du métal : mat, et sans reflet coloré.
  const verdigris: N = smoothstep(0.42, 0.62, (texture(tex.noise, uv().mul(0.8)) as N).r).toVar();
  copper.colorNode = mix(vec3(0.72, 0.33, 0.17), vec3(0.16, 0.36, 0.29), verdigris);
  copper.roughnessNode = mix(float(0.34), float(0.88), verdigris);
  copper.metalnessNode = mix(float(0.95), float(0.05), verdigris);

  const speckle = (scale: number): N => (texture(tex.noise, uv().mul(scale)) as N).g;
  const plain = (a: [number, number, number], b: [number, number, number], roughness: number, scale = 1.5) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness, side: THREE.DoubleSide });
    m.colorNode = mix(vec3(...a), vec3(...b), speckle(scale));
    return m;
  };
  /** Même mélange de deux teintes, sur une photo drapée ; `size` : mètres couverts par la photo. */
  const drawn = (photo: Photo, size: number, a: [number, number, number], b: [number, number, number], roughness: number, relief: number) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness, side: THREE.DoubleSide }), at: N = drape().div(size).toVar();
    m.colorNode = mix(vec3(...a), vec3(...b), (texture(tex.noise, at.mul(0.35)) as N).r).mul(gain((texture(photo.c, at) as N).rgb));
    m.normalNode = normalMap(vec3((texture(photo.d, at) as N).xy, 1), vec2(relief));
    return m;
  };
  // Pierres scannées, couchées en longueur sur x comme les formes calculées qu'elles remplacent.
  const scan = (name: 'pierre' | 'silex', size: number, mat: (m: Model) => THREE.Material): Look | null => {
    const m = models[name];
    return m ? { geo: m.geo.clone().rotateY(Math.PI / 2).scale(size, size, size), mat: mat(m) } : null;
  };
  // Silex : un rognon cassé net, aux facettes luisantes.
  const flint = new THREE.IcosahedronGeometry(1, 1), fp = flint.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const k = 0.78 + 0.35 * Math.sin(fp.getX(i) * 5.1 + fp.getY(i) * 3.7) * Math.cos(fp.getZ(i) * 4.3);
    fp.setXYZ(i, fp.getX(i) * k * 0.12, fp.getY(i) * k * 0.05 + 0.045, fp.getZ(i) * k * 0.075);
  }
  flint.computeVertexNormals();
  const flintMat = plain([0.035, 0.036, 0.042], [0.15, 0.14, 0.13], 0.24, 2);
  flintMat.flatShading = true;

  // Fougère : une rosette de frondes découpées.
  const fronds: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 7; f++) {
    const a = (f / 7) * 6.28 + rand() * 0.5, len = 0.34 + rand() * 0.16;
    for (let k = 1; k < 13; k++) {
      const t = k / 13, w = 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.12)), y = 0.03 + 0.26 * Math.sin(t * 2.4);
      for (const side of [-1, 1]) {
        fronds.push(new THREE.PlaneGeometry(w, 0.024).translate((w / 2) * side, 0, 0).rotateX(-1.2).rotateY(side * 0.45).translate(0, y, t * len).rotateY(a));
      }
    }
  }
  const rounds = (list: [number, number, number, number][], squash = 1) => mergeGeometries(list.map(([x, y, z, radius]) => new THREE.SphereGeometry(radius, 10, 8).scale(1, squash, 1).translate(x, y, z)));
  const berries = Array.from({ length: 16 }, (_, i): [number, number, number, number] => {
    const a = i * 2.4, d = 0.03 + 0.1 * Math.sqrt(i / 16);
    return [Math.cos(a) * d, 0.05 + 0.08 * rand(), Math.sin(a) * d, 0.013 + rand() * 0.006];
  });
  const lumpy = (seed: number, x: number, y: number, z: number) => rockGeometry(seed, 5).scale(x, y, z).translate(0, y * 0.75, 0);
  const uvs = (g: THREE.BufferGeometry, k = 5) => {
    const p = g.attributes.position;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [p.getX(i) * k, (p.getZ(i) + p.getY(i)) * k]).flat(), 2));
    return g;
  };
  const amber = new THREE.MeshPhysicalNodeMaterial({ color: 0x8a4a10, roughness: 0.12, emissive: 0x2a1000, clearcoat: 0.6 });
  const hide = cloth.clone().scale(0.95, 1.5, 1.1);
  const boneGeo = mergeGeometries([
    tube([[-0.17, 0.03, 0], [0, 0.035, 0.008], [0.17, 0.03, 0]], 0.013, 8, 7),
    ...[[-0.175, 0.012], [-0.175, -0.012], [0.175, 0.013], [0.175, -0.013]].map(([x, z]) => new THREE.SphereGeometry(0.02, 9, 7).translate(x, 0.031, z)),
  ]);

  // Poisson : un fuseau aplati, une queue et des nageoires fines.
  const fish = (long: number, tall: number) => {
    const body = new THREE.SphereGeometry(1, 16, 12), p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), slim = x < 0 ? 1 - 0.78 * (-x) ** 1.5 : 1 - 0.25 * x * x;
      p.setXYZ(i, x * long, p.getY(i) * tall * slim + 0.045, p.getZ(i) * 0.026 * slim);
    }
    body.computeVertexNormals();
    const fin = (pts: [number, number][]) => {
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y + 0.045)));
      return new THREE.ShapeGeometry(shape).toNonIndexed();
    };
    const all = [body.toNonIndexed(), fin([[-long * 0.9, 0], [-long * 1.4, tall * 1.25], [-long * 1.2, 0], [-long * 1.4, -tall * 1.25]]), fin([[-long * 0.35, tall * 0.7], [-long * 0.2, tall * 1.6], [long * 0.35, tall * 0.8]]), fin([[0, -tall * 0.75], [-long * 0.25, -tall * 1.45], [-long * 0.3, -tall * 0.65]])];
    return uvs(mergeGeometries(all), 9).rotateX(1.35);
  };
  const abyss = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, side: THREE.DoubleSide, color: 0x0c1418 });
  const spots: N = smoothstep(0.56, 0.66, (texture(tex.noise, uv().mul(1.3)) as N).g);
  abyss.emissiveNode = vec3(0.1, 0.8, 0.62).mul(spots.mul(1.3).add(0.05));
  const nails = mergeGeometries([0, 1, 2, 3, 4].flatMap((i) => {
    const turn = i * 1.3, x = (i - 2) * 0.035;
    return [new THREE.CylinderGeometry(0.004, 0.0075, 0.15, 5), new THREE.CylinderGeometry(0.016, 0.014, 0.01, 6).translate(0, -0.078, 0)].map((g) => g.rotateZ(Math.PI / 2).rotateY(turn).translate(x, 0.015 + (i % 2) * 0.012, (i % 3) * 0.02 - 0.02));
  }));
  const iron = plain([0.05, 0.042, 0.038], [0.2, 0.1, 0.055], 0.7, 6);
  // La rouille ronge le fer par plaques : elle est mate, le fer nu brille encore un peu.
  const rust: N = speckle(6);
  iron.roughnessNode = mix(float(0.42), float(0.95), smoothstep(0.35, 0.6, rust));
  iron.metalnessNode = mix(float(0.9), float(0.08), smoothstep(0.35, 0.6, rust));

  // Bambou : une canne coupée, ses nœuds, un départ de feuilles.
  const reed = plain([0.17, 0.2, 0.06], [0.4, 0.38, 0.17], 0.42, 1.2);
  // Sel : des cubes serrés, comme la mer les laisse en séchant.
  const grains = mergeGeometries(Array.from({ length: 46 }, () => {
    const a = rand() * 6.28, d = Math.sqrt(rand()) * 0.12, s = 0.016 + rand() * 0.026;
    return new THREE.BoxGeometry(s, s, s).rotateX(rand() * 0.8).rotateY(rand() * 6).translate(Math.cos(a) * d, 0.012 + (0.12 - d) * 0.5 * rand(), Math.sin(a) * d);
  }));
  const salt = new THREE.MeshPhysicalNodeMaterial({ color: 0xd8d6cf, roughness: 0.28, clearcoat: 0.4 });
  // Nacre : une grande coquille creuse, dont les reflets tournent avec le regard.
  const shell = new THREE.SphereGeometry(0.11, 22, 9, 0, Math.PI * 2, 0, 1.15), sp = shell.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const a = Math.atan2(sp.getZ(i), sp.getX(i)), rib = 1 + 0.05 * Math.sin(a * 9) + 0.12 * Math.cos(a);
    sp.setXYZ(i, sp.getX(i) * rib * 1.25, 0.075 - sp.getY(i) * 0.62, sp.getZ(i) * rib);
  }
  shell.computeVertexNormals();
  const pearl = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.16, side: THREE.DoubleSide, clearcoat: 0.5 });
  const sheen: N = (normalView as N).z.abs().mul(9).add((texture(tex.noise, uv()) as N).r.mul(5));
  pearl.colorNode = vec3(0.52, 0.5, 0.49).add(vec3(sin(sheen), sin(sheen.add(2.1)), sin(sheen.add(4.2))).mul(0.11));
  // Obsidienne : le même rognon que le silex, cassé plus net, noir et brillant.
  const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x07070a, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.05 });
  glass.flatShading = true;

  // Pierre verte : une gangue grise, mangée de coulures.
  const ore = new THREE.MeshStandardNodeMaterial({ roughness: 0.62 }), vein: N = (texture(tex.noise, drape().mul(1.7)) as N).toVar();
  ore.colorNode = mix(vec3(0.2, 0.17, 0.14), mix(vec3(0.03, 0.2, 0.13), vec3(0.16, 0.5, 0.36), vein.r), smoothstep(0.4, 0.56, vein.g));

  // Pierre lourde, sombre et semée d'éclats ; pierre rouge, qui tache les doigts.
  const vug = (a: [number, number, number], b: [number, number, number], c: [number, number, number], roughness: number, metalness = 0) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness, metalness }), at: N = (texture(tex.noise, drape().mul(2.3)) as N).toVar();
    m.colorNode = mix(mix(vec3(...a), vec3(...b), at.r), vec3(...c), smoothstep(0.54, 0.64, at.g));
    return m;
  };
  const chunk = (seed: number, x: number, y: number, z: number) => rockGeometry(seed, 5).scale(x, y, z).translate(0, y * 0.6, 0);

  return {
    ...findLooks(tex),
    minerai: { geo: rockGeometry(15, 5).scale(0.13, 0.1, 0.11).translate(0, 0.06, 0), mat: ore },
    lourde: { geo: chunk(27, 0.12, 0.09, 0.1), mat: vug([0.055, 0.05, 0.05], [0.12, 0.11, 0.11], [0.5, 0.51, 0.52], 0.34, 0.25) },
    rouge: { geo: chunk(38, 0.14, 0.09, 0.11), mat: vug([0.2, 0.055, 0.03], [0.4, 0.125, 0.06], [0.09, 0.05, 0.05], 0.85) },
    etain: { geo: mergeGeometries([chunk(51, 0.085, 0.05, 0.06), chunk(52, 0.055, 0.04, 0.05).translate(0.085, 0, 0.03)]), mat: vug([0.5, 0.52, 0.54], [0.66, 0.68, 0.7], [0.36, 0.37, 0.4], 0.3, 0.9) },
    ferbrut: { geo: mergeGeometries([chunk(63, 0.1, 0.075, 0.08), chunk(64, 0.05, 0.05, 0.05).translate(-0.08, 0, 0.05)]), mat: vug([0.05, 0.047, 0.05], [0.16, 0.14, 0.13], [0.26, 0.1, 0.045], 0.6, 0.45) },
    astre: { geo: mergeGeometries([chunk(77, 0.08, 0.06, 0.06), chunk(78, 0.045, 0.05, 0.05).translate(0.07, 0, -0.03)]), mat: vug([0.14, 0.19, 0.3], [0.3, 0.38, 0.54], [0.62, 0.74, 0.92], 0.22, 0.9) },
    bambou: { geo: mergeGeometries([CANE.clone().scale(0.95, 1, 1), ...[0.3, 0.62, 0.9].map((k) => CANE.clone().scale(0.16, 0.22, 0.22).rotateY(k * 3).translate(0.2 + k * 0.2, 0.035, 0.05 * Math.sin(k * 9)))]), mat: reed },
    sel: { geo: grains, mat: salt },
    nacre: { geo: shell, mat: pearl },
    obsidienne: { geo: uvs(flint.clone().scale(1.15, 1.25, 1.2)), mat: glass },
    igname: { geo: uvs(mergeGeometries([lumpy(41, 0.15, 0.055, 0.06), lumpy(42, 0.075, 0.04, 0.045).rotateY(0.9).translate(0.1, 0, 0.05)]), 6), mat: drawn(tex.photo.torchis, 0.6, [0.13, 0.085, 0.05], [0.27, 0.18, 0.11], 0.95, 1.8) },
    poisson: { geo: shoal.sar, mat: robe },
    lanterne: { geo: fish(0.11, 0.055), mat: abyss },
    fer: { geo: nails, mat: iron },
    silex: scan('silex', 1.6, (m) => scanMaterial(m, [0.62, 0.6, 0.6], 0.35, 0.3, 1, 0, !!tex.paint)) ?? { geo: uvs(flint), mat: flintMat },
    fougere: { geo: mergeGeometries(fronds), mat: tex.paint ? manner(drawn(tex.photo.chaume, 0.9, [0.5, 0.32, 0.12], [0.84, 0.6, 0.25], 0.95, 0), 'peint') : drawn(tex.photo.chaume, 0.9, [0.15, 0.1, 0.045], [0.31, 0.225, 0.11], 0.95, 1.6) },
    resine: { geo: rounds([[0, 0.03, 0, 0.045], [0.05, 0.02, 0.02, 0.03], [-0.045, 0.018, -0.02, 0.026], [0.01, 0.055, 0.01, 0.028]], 0.8), mat: amber },
    argile: { geo: uvs(lumpy(21, 0.15, 0.07, 0.12), 4), mat: tex.paint ? manner(drawn(tex.photo.torchis, 1.1, [0.58, 0.39, 0.24], [0.76, 0.55, 0.36], 0.92, 0), 'peint') : drawn(tex.photo.torchis, 1.1, [0.3, 0.195, 0.12], [0.46, 0.32, 0.2], 0.92, 1.5) },
    baies: { geo: mergeGeometries([rounds(berries), tube([[0, 0, 0], [0.02, 0.06, 0.02], [0.08, 0.12, 0.05]], 0.004, 8, 5), tube([[0, 0, 0], [-0.03, 0.07, -0.02], [-0.09, 0.11, -0.05]], 0.004, 8, 5)]), mat: plain([0.16, 0.012, 0.03], [0.3, 0.03, 0.05], 0.25) },
    chair: { geo: uvs(lumpy(33, 0.11, 0.045, 0.07), 7), mat: plain([0.24, 0.06, 0.05], [0.4, 0.17, 0.14], 0.38) },
    peau: { geo: hide, mat: plain([0.17, 0.12, 0.08], [0.33, 0.25, 0.18], 0.95, 4) },
    os: { geo: boneGeo, mat: plain([0.5, 0.45, 0.35], [0.66, 0.61, 0.5], 0.6) },
    pierre: scan('pierre', 0.95, (m) => scanMaterial(m, [0.66, 0.68, 0.7], 0.25, 0.9, 1, 0, !!tex.paint)) ?? { geo: rockGeometry(9, 4).scale(0.14, 0.1, 0.12).translate(0, 0.06, 0), mat: rockMaterial(tex) },
    bois: { geo: wood, mat: woodMaterial(tex, 0x8a7560) },
    liane: { geo: tube(loops, 0.014, 130, 5), mat: vine },
    algue: { geo: mergeGeometries(ribbons), mat: weed },
    toile: { geo: cloth, mat: sail },
    cuivre: { geo: sheets, mat: copper },
  };
}

/** Canne d'un mètre, couchée sur x, avec ses nœuds. */
const CANE = new THREE.LatheGeometry(
  Array.from({ length: 31 }, (_, i) => {
    const y = i / 30, from = Math.abs(((y * 4 + 0.35) % 1) - 0.5);
    return new THREE.Vector2(0.026 - 0.004 * y + (from < 0.06 ? 0.005 : 0), y - 0.5);
  }), 9,
).rotateZ(-Math.PI / 2).translate(0, 0.03, 0);

/** Nasse : une corbeille allongée, ouverte en entonnoir d'un côté. Couchée sur x. */
const BASKET = (() => {
  const wide = (t: number) => 0.24 * Math.sin(0.55 + 2.1 * t) + 0.02, parts: THREE.BufferGeometry[] = [];
  const hoop = (t: number, r: number) => parts.push(new THREE.TorusGeometry(r, 0.009, 5, 18).rotateY(Math.PI / 2).translate(t * 1.1 - 0.55, 0.24, 0));
  for (let i = 0; i <= 11; i++) hoop(i / 11, wide(i / 11));
  for (let i = 1; i < 5; i++) hoop(i * 0.07, wide(0) * (1 - i * 0.19));
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2, at = (t: number, r: number): [number, number, number] => [t * 1.1 - 0.55, 0.24 + Math.sin(a) * r, Math.cos(a) * r];
    parts.push(tube([0, 0.25, 0.5, 0.75, 1].map((t) => at(t, wide(t))), 0.008, 10, 4), tube([at(0, wide(0)), at(0.28, wide(0) * 0.24)], 0.007, 3, 4));
  }
  return mergeGeometries(parts);
})();

/** Perche droite, écorcée à la main : à peine irrégulière. */
const POLE = new THREE.CylinderGeometry(0.02, 0.025, 1, 9, 14).rotateZ(-Math.PI / 2).translate(0, 0.03, 0);
{
  const p = POLE.attributes.position, t = POLE.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), k = 1 + 0.12 * Math.sin(x * 21) + 0.08 * Math.sin(x * 47 + p.getZ(i) * 90);
    p.setXYZ(i, x, 0.03 + (p.getY(i) - 0.03) * k + 0.012 * Math.sin(x * 5), p.getZ(i) * k + 0.01 * Math.sin(x * 4 + 1));
    t.setXY(i, t.getX(i) * 0.8, t.getY(i) * 1.6);
  }
  POLE.computeVertexNormals();
}

/** Ce qui se coule, le plus dur d'abord. */
const METALS: BaseId[] = ['astre', 'fer', 'ferbrut', 'cuivre', 'etain'];
/** La lame coulée, couchée à plat et pointée le long de x : à la taille d'un éclat. */
const CAST_HEAD = CAST.clone().rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).scale(0.8, 1.6, 1.1).translate(-0.02, 0.02, 0);

/** Longueur d'une canne : le fil part de son extrémité. */
export const ROD = 1.9;
/** Les poissons, tous d'une même matière. */
const shoal = fishShapes(), robe = fishMaterial();

/** Pointe recourbée et son ardillon. */
const HOOK = mergeGeometries([
  tube([[0.1, 0.03, 0], [0, 0.03, 0.005], [-0.07, 0.03, -0.01], [-0.095, 0.03, -0.045], [-0.06, 0.03, -0.075], [-0.015, 0.03, -0.07]], 0.009, 22, 6),
  new THREE.ConeGeometry(0.012, 0.035, 6).rotateZ(-Math.PI / 2).translate(0, 0.03, -0.069),
]);

/** Panneau de `w` sur `h`, debout au-dessus de l'origine : des montants, et des brins qui passent devant puis derrière. */
export function lattice(w: number, h: number, stakes = 6, rows = 11, thick = 0.016, wall = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < stakes; i++) {
    const x = (i / (stakes - 1) - 0.5) * (w - 0.08), tall = h * (1.02 + 0.05 * Math.sin(i * 5.1));
    parts.push(new THREE.CylinderGeometry(thick * 0.9, thick * 1.25, tall, wall ? 5 : 6, 1, wall).translate(x, tall / 2, 0));
  }
  for (let j = 0; j < rows; j++) {
    const y = ((j + 0.6) / rows) * h, side = j % 2 ? 1 : -1, points: THREE.Vector3[] = [];
    for (let i = 0; i <= stakes * 2; i++) {
      const t = i / (stakes * 2);
      points.push(new THREE.Vector3((t - 0.5) * w, y + 0.012 * Math.sin(i * 2.3 + j * 1.7), side * thick * 1.7 * Math.cos(t * (stakes - 1) * Math.PI)));
    }
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), stakes * (wall ? 2 : 4), thick * (0.75 + 0.2 * Math.sin(j * 3.3)), wall ? 4 : 5));
  }
  return mergeGeometries(parts);
}

/** Garniture de terre lissée à la main sur un panneau : inégale, plus mince en haut. */
export function daub(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w * 0.985, h * 0.96, 0.085, 26, 22, 1).translate(0, h * 0.48, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), top = Math.max(0, y / h - 0.8);
    const bump = 0.012 * Math.sin(x * 9 + y * 5) + 0.009 * Math.sin(x * 21 - y * 17) + 0.006 * Math.sin(y * 37 + x * 3);
    p.setXYZ(i, x, y + top * 0.22 * Math.sin(x * 11 + 1), p.getZ(i) * (1 - top * 1.6) + Math.sign(p.getZ(i)) * bump);
  }
  g.computeVertexNormals();
  return g;
}

/** Pelle d'une rame : un panneau court et serré, le long du manche. */
const BLADE = lattice(0.32, 0.5, 6, 14, 0.012).rotateZ(-Math.PI / 2).rotateX(Math.PI / 2);
const SMALL_LATTICE = lattice(0.9, 0.7, 6, 8, 0.018).rotateX(-Math.PI / 2).translate(0, 0.03, 0.35);
const SMALL_DAUB = daub(0.9, 0.7).rotateX(-Math.PI / 2).translate(0, 0.03, 0.35);

/** Lien noué en collier, à plat. */
const LOOP = new THREE.TorusGeometry(0.14, 0.006, 5, 40).rotateX(Math.PI / 2).translate(0, 0.012, 0);

const PLAIN_KIN = { tint: new THREE.Vector3(1, 1, 1), glow: new THREE.Vector3() };
/** Teinte propre à une variété, d'après ce qui la distingue ; rien pour une matière ordinaire. */
export function kinOf(m: Matter): typeof PLAIN_KIN | null {
  if (!isVariety(m)) return null;
  const root = origin(m).props, tint = new THREE.Vector3(1, 1, 1), more = (k: Property) => m.props[k] - root[k];
  const lean = (d: number, r: number, g: number, b: number) => tint.multiply(TINT.set(1, 1, 1).lerp(TINT_TO.set(r, g, b), Math.min(1, Math.max(0, d) * 2.2)));
  lean(more('durete'), 0.7, 0.82, 1.15);
  lean(-more('durete'), 1.35, 1.12, 1.2);
  lean(more('inflammabilite'), 1.7, 0.75, 0.35);
  lean(more('souplesse'), 0.8, 1.35, 0.75);
  lean(more('vivant'), 0.75, 1.5, 0.6);
  lean(-more('vivant'), 1.5, 1.45, 1.3);
  return { tint, glow: new THREE.Vector3(0.05, 0.42, 0.36).multiplyScalar(Math.max(0, more('instabilite')) * 1.2) };
}
const TINT = new THREE.Vector3(), TINT_TO = new THREE.Vector3();
/** Laisse chaque objet teinter une matière partagée : aucun matériau de plus par variété. */
function kindred(m: THREE.MeshStandardNodeMaterial): void {
  const read = (k: 'tint' | 'glow'): N => (uniform(new THREE.Vector3()) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }) => ((object.userData.kin as typeof PLAIN_KIN | undefined) ?? PLAIN_KIN)[k]);
  m.colorNode = ((m.colorNode ?? materialColor) as N).mul(read('tint'));
  m.emissiveNode = ((m.emissiveNode ?? materialEmissive) as N).add(read('glow'));
}

/** Là où vont les objets ramassés : à hauteur de ceinture. */
const POCKET = new THREE.Vector3(), LENS = new THREE.Matrix4();

export class Items {
  readonly group = new THREE.Group();
  readonly pickups: Pickup[] = [];
  private readonly spans = new WeakMap<THREE.Object3D, THREE.Vector3>();
  readonly looks: Record<BaseId, Look>;
  /** Matières nées du feu et de la houe. */
  readonly works: Record<Work, THREE.MeshStandardNodeMaterial>;
  private readonly rocks: MeshBVH;
  /** Ce que l'île sème en nombre : une forme, un seul ordre de dessin. */
  /** D'où l'on regarde : ce qui est hors champ n'est pas dessiné. */
  camera: THREE.Camera | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly ball = new THREE.Sphere(undefined, 1);
  private readonly herds: { herd: Herd; geometry: THREE.BufferGeometry; material: THREE.Material }[];
  private readonly fetched: { object: THREE.Object3D; from: THREE.Vector3; t: number }[] = [];

  /** Ce que l'île fait naître à la place d'une matière semée, selon son rang ; la même tant que rien ne s'éveille. */
  wild: (base: Matter, i: number) => Matter = (m) => m;
  /** Hâte avec laquelle repousse ce qu'on a ramassé. */
  haste = 1;
  /** Et ce que la saison y change. */
  vigour = 1;

  constructor(readonly tex: Textures, models: Models, rockCollider: THREE.Mesh, private readonly trunks: readonly Trunk[]) {
    this.looks = buildLooks(tex, models);
    this.works = workLooks(tex);
    for (const { mat } of Object.values(this.looks)) kindred(mat as THREE.MeshStandardNodeMaterial);
    kindred(this.works.pousse);
    kindred(this.works.alliage);
    kindred(this.works.mie);
    this.herds = Object.values(this.looks).map(({ geo, mat }) => ({ herd: new Herd(geo, mat), geometry: geo, material: mat }));
    this.group.add(...this.herds.flatMap((h) => h.herd.meshes));
    this.rocks = new MeshBVH(rockCollider.geometry.clone());
    if (WRECKED) {
      this.scatter();
      this.flotsam();
    } else if (isle.far) this.forage(isle.far);
    else this.spread();
  }

  /** Aspect d'un objet, déduit de ce qu'il contient : manche, têtes, liens, algues. */
  mesh(matter: Matter): THREE.Group {
    const group = this.figure(matter), kin = kinOf(matter);
    if (kin) for (const o of group.children) o.userData.kin = kin;
    return group;
  }

  private figure(matter: Matter): THREE.Group {
    const group = new THREE.Group();
    const rand = rng([...plainKey(matter)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7));
    const count = (id: BaseId) => Math.min(4, matter.content[id] ?? 0);
    const alone = Object.values(matter.content).reduce((a, b) => a + b, 0) === 1;
    const add = (id: BaseId) => {
      const m = new THREE.Mesh(this.looks[id].geo, this.looks[id].mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    if (alone && !matter.plan) {
      if (matter.fired) {
        const b = add(Object.keys(matter.content)[0] as BaseId);
        [b.geometry, b.material] = [BRICK, this.works.cuite];
        return group;
      }
      const m = add(Object.keys(matter.content)[0] as BaseId);
      if (matter.fish && matter.fish !== 'lanterne') m.geometry = shoal[matter.fish];
      return group;
    }
    if (matter.plan && this.shape(matter, add)) return group;
    for (const id of ['silex', 'os', 'argile', 'resine', 'fougere', 'peau', 'chair', 'poisson', 'lanterne', 'fer', 'baies', 'igname', 'obsidienne', 'nacre', 'sel', 'palourde', 'loupe', 'etoile', 'lourde', 'rouge', 'etain', 'ferbrut', 'astre', 'graisse', 'corne', 'plume', 'epis', 'oeuf'] as BaseId[]) {
      for (let i = 0; i < count(id); i++) {
        const m = add(id);
        m.position.set((rand() - 0.5) * 0.4, 0.02 + rand() * 0.06, (rand() - 0.5) * 0.2);
        m.rotation.y = rand() * 6;
      }
    }
    for (let i = 0; i < count('bois'); i++) {
      const m = add('bois');
      m.rotation.set((rand() - 0.5) * 0.3, (i % 2 ? 1 : 0) * 0.45 + rand() * 0.3, (rand() - 0.5) * 0.2);
      m.position.y = i * 0.055;
    }
    for (let i = 0; i < count('bambou'); i++) {
      const m = add('bambou');
      m.rotation.set(0, i * 0.4 + rand() * 0.3, (rand() - 0.5) * 0.2);
      m.position.y = i * 0.05;
    }
    const tip = matter.content.bois ? 0.36 : 0;
    for (let i = 0; i < count('pierre'); i++) {
      const m = add('pierre');
      const side = i % 2 ? -1 : 1;
      m.position.set(tip * side + (tip ? 0 : i * 0.16 - 0.1), 0.03 + Math.floor(i / 2) * 0.12, (rand() - 0.5) * 0.08);
      m.rotation.y = rand() * 6;
    }
    for (let i = 0; i < count('cuivre'); i++) {
      const m = add('cuivre');
      m.position.set(-tip + i * 0.14, 0.02 + i * 0.04, 0);
      m.rotation.set(0, rand() * 6, 0.3);
    }
    for (let i = 0; i < count('toile'); i++) {
      const m = add('toile');
      m.scale.set(0.55, 1.3, 0.7);
      m.position.set(tip ? 0.12 - i * 0.2 : 0, 0.06 + i * 0.03, 0);
      m.rotation.y = rand() * 0.8;
    }
    for (let i = 0; i < count('liane'); i++) {
      const m = add('liane');
      m.scale.set(0.5, 0.9, 0.5);
      m.rotation.set(0, rand() * 6, Math.PI / 2 + (rand() - 0.5) * 0.4);
      m.position.set(tip ? tip - 0.1 - i * 0.2 : i * 0.08, 0.1, 0);
    }
    for (let i = 0; i < count('algue'); i++) {
      const m = add('algue');
      m.scale.setScalar(0.75);
      m.rotation.y = rand() * 6;
      m.position.set((rand() - 0.5) * 0.3, 0.05, (rand() - 0.5) * 0.12);
    }
    return group;
  }

  /** Silhouette d'un objet reconnu, faite de ses propres matières. Faux si l'amas ordinaire suffit. */
  private shape(m: Matter, add: (id: BaseId) => THREE.Mesh): boolean {
    const pick = (...ids: BaseId[]) => ids.find((id) => m.content[id]) ?? ids[0];
    const shaft = (length: number, x = 0, z = 0) => {
      const s = add(pick('bois', 'bambou', 'os')), pole = m.content.bois || m.content.bambou;
      if (pole) s.geometry = m.content.bois ? POLE : CANE;
      const thick = pole ? 1 : 1.5;
      s.scale.set(length / (pole ? 1 : 0.37), thick, thick);
      s.position.set(x, 0, z);
      return s;
    };
    const wrap = (x: number, size = 0.18) => {
      const w = add(pick('liane', 'peau', 'toile', 'fougere'));
      w.scale.set(size, size * 2.6, size);
      w.rotation.z = Math.PI / 2;
      w.position.set(x + 0.04, 0.045, 0);
      return w;
    };
    /** Une lame coulée prend l'aspect de son métal. */
    const metal = (o: THREE.Mesh) => {
      const of = m.forged?.of;
      o.material = !of ? (m.content.fer ? this.works.acier : this.works.lingot) : of === 'de cuivre' ? this.works.lingot : of === 'de fer' ? this.works.acier : this.works.alliage;
      if (o.material === this.works.alliage) o.userData.kin = metalKin(of!);
    };
    const head = (x: number, sx: number, sy: number, sz: number) => {
      const h = add(pick('silex', 'obsidienne', 'cuivre', 'pierre', 'fer', 'nacre'));
      if (m.forged) {
        h.geometry = CAST_HEAD;
        metal(h);
      }
      h.scale.set(sx, sy, sz);
      h.position.set(x, 0.01, 0);
      return h;
    };
    switch (m.plan) {
      case 'eclat':
        head(0, 1.1, 0.5, 0.6);
        return true;
      case 'couteau':
        head(0.12, 1.3, 0.4, 0.45);
        for (const x of [-0.09, -0.05, -0.01]) {
          const w = wrap(x, 0.09);
          w.scale.y = 0.3;
          w.position.y = 0.02;
        }
        return true;
      case 'hache': {
        shaft(0.75);
        // Fer dressé, tranchant vers l'avant.
        const iron = head(0.31, 0.75, 0.8, 1.7);
        iron.rotation.x = Math.PI / 2;
        iron.position.set(0.31, 0.13, -0.04);
        wrap(0.26, 0.2);
        return true;
      }
      case 'masse': {
        shaft(0.75);
        head(0.34, 0.95, 1.2, 1.1);
        wrap(0.24, 0.24);
        return true;
      }
      case 'lance':
        shaft(1.1, -0.45);
        shaft(1.1, 0.4);
        head(1.02, 1.3, 0.55, 0.5);
        wrap(0.9, 0.17);
        wrap(-0.03, 0.17);
        return true;
      case 'hamecon': {
        const h = add(pick('os', 'bois'));
        h.geometry = HOOK;
        return true;
      }
      case 'canne': {
        const rod = shaft(ROD);
        rod.scale.y *= 0.55;
        rod.scale.z *= 0.55;
        rod.position.y = 0.014;
        wrap(-ROD / 2 + 0.1, 0.17);
        wrap(ROD / 2 - 0.05, 0.1);
        return true;
      }
      case 'torche': {
        shaft(0.7);
        const r = add('resine');
        r.scale.set(1.5, 0.75, 0.75);
        r.position.set(0.32, 0.012, 0);
        return true;
      }
      case 'balancier':
      case 'flotteur':
        for (let i = 0; i < 3; i++) shaft(1.9, 0, (i - 1) * 0.2).scale.set(1.9, 4, 4);
        for (const x of [-0.6, 0.6]) {
          const w = add(pick('liane', 'peau', 'toile'));
          w.scale.set(0.35, 1.2, 1.7);
          w.position.set(x, 0.17, 0);
        }
        return true;
      case 'voile': {
        shaft(1.5, 0, 0);
        for (let i = 0; i < 2; i++) {
          const c = add(pick('toile', 'peau', 'fougere', 'plume'));
          c.scale.set(1.15, 1.6, 0.6);
          c.position.set((i - 0.5) * 0.7, 0.05, 0);
        }
        return true;
      }
      case 'claie':
      case 'mur': {
        add(pick('bois', 'bambou', 'os')).geometry = SMALL_LATTICE;
        if (m.plan === 'mur') add('argile').geometry = SMALL_DAUB;
        return true;
      }
      case 'moellon':
        for (let i = 0; i < 7; i++) {
          const s = add(i % 2 ? pick('silex', 'pierre', 'cuivre') : pick('pierre', 'silex', 'cuivre'));
          s.position.set(((i % 4) - 1.5) * 0.17 + (i > 3 ? 0.08 : 0), i > 3 ? 0.12 : 0, (i % 2) * 0.03);
          s.rotation.y = i * 2.1;
          s.scale.set(1.3, 0.95, 1.2);
        }
        return true;
      case 'rame':
      case 'gouvernail': {
        // Un panneau serré au bout du manche.
        const long = m.plan === 'rame' ? 1.35 : 1.9;
        shaft(long);
        const blade = add(pick('bois', 'bambou'));
        blade.geometry = BLADE;
        blade.position.set(long / 2 - 0.1, 0.03, 0);
        for (const x of [-0.06, 0.16]) wrap(long / 2 + x, 0.2);
        return true;
      }
      case 'grenier':
      case 'atelier':
      case 'ponton':
        // Les panneaux à plat l'un sur l'autre, ce qui les portera posé dessus.
        for (let i = 0; i < (m.plan === 'atelier' ? 1 : 2); i++) {
          const c = add(pick('bois', 'bambou', 'os'));
          c.geometry = SMALL_LATTICE;
          c.position.y = i * 0.07;
          c.rotation.y = i * 0.12;
        }
        for (const z of [-0.14, 0.12]) shaft(1.15, 0, z).position.y = 0.12;
        if (m.plan === 'grenier') for (let i = 0; i < 2; i++) {
          const c = add(pick('fougere', 'peau', 'toile', 'plume'));
          c.position.set(i * 0.5 - 0.25, 0.14, 0);
          c.rotation.y = i * 1.4;
        }
        if (m.plan === 'atelier') add(pick('pierre', 'silex', 'cuivre')).position.set(0.12, 0.14, 0.02);
        return true;
      case 'puits': {
        for (let i = 0; i < 5; i++) {
          const s = add(pick('pierre', 'silex', 'cuivre')), a = i * 1.257;
          s.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17);
          s.rotation.y = i * 2.1;
        }
        shaft(0.8).position.y = 0.11;
        wrap(0, 0.17).position.y = 0.12;
        return true;
      }
      case 'membrure': {
        for (const z of [-0.05, 0.05]) shaft(1.6, 0, z);
        for (const x of [-0.5, -0.17, 0.17, 0.5]) wrap(x, 0.2);
        return true;
      }
      case 'bordage':
        for (let i = 0; i < 3; i++) shaft(1.5, 0, (i - 1) * 0.13).scale.set(1.5, 0.55, 3.2);
        for (const x of [-0.5, 0, 0.5]) {
          const n = add(pick('cuivre', 'fer', 'ferbrut', 'etain', 'astre'));
          n.scale.set(0.12, 0.3, 1.1);
          n.position.set(x, 0.03, 0);
        }
        return true;
      case 'pirogue':
      case 'double':
      case 'voilier':
      case 'goelette': {
        // La coque entière, bien plus petite : ce que l'on porte n'est qu'une idée de ce qu'elle sera.
        for (const [geometry, look] of model(m.plan, m.plan === 'voilier' || m.plan === 'goelette' ? pick('bois', 'bambou') : pick('peau', 'toile', 'fougere', 'plume'), pick('bois', 'bambou'))) add(look).geometry = geometry;
        return true;
      }
      case 'ossature':
        for (let i = 0; i < 5; i++) shaft(1.5, 0, (i - 2) * 0.07).position.y = i % 2 ? 0.05 : 0;
        for (const x of [-0.45, 0.45]) wrap(x, 0.34);
        return true;
      case 'toit':
      case 'toitepais':
      case 'toitetanche': {
        shaft(1.3, 0, -0.18);
        const layers = m.plan === 'toit' ? 1 : 2;
        for (let i = 0; i < layers * 2; i++) {
          const c = add(pick('fougere', 'peau', 'toile', 'plume'));
          c.scale.set(1.1, 1.5, 0.95);
          c.position.set(((i % 2) - 0.5) * 0.55, 0.04 + Math.floor(i / 2) * 0.05, 0.05 - Math.floor(i / 2) * 0.06);
          c.rotation.y = i * 1.3;
        }
        if (m.plan === 'toitetanche') {
          const r = add('resine');
          r.scale.set(4.2, 0.7, 0.6);
          r.position.set(0, 0.09, -0.06);
        }
        return true;
      }
      case 'torchis':
        for (let i = 0; i < 3; i++) {
          const c = add('argile');
          c.position.set((i - 1) * 0.13, i === 1 ? 0.06 : 0, (i % 2) * 0.06);
          c.rotation.y = i * 2;
        }
        add(pick('fougere', 'toile', 'peau', 'plume')).scale.setScalar(0.7);
        return true;
      case 'litiere':
        for (let i = 0; i < 3; i++) {
          const c = add(pick('fougere', 'peau', 'toile', 'plume'));
          c.scale.set(1.15, 1.3, 1);
          c.position.set((i - 1) * 0.2, 0.02 + (i % 2) * 0.04, 0);
          c.rotation.y = i * 2.1;
        }
        return true;
      case 'potcru':
      case 'pot':
      case 'eau':
      case 'lait':
      case 'potage': {
        const id = Object.keys(m.content)[0] as BaseId, raw = m.plan === 'potcru', pot = add(id);
        [pot.geometry, pot.material] = [POT, raw ? this.looks.argile.mat : this.works.cuite];
        if (m.plan === 'eau' || m.plan === 'potage' || m.plan === 'lait') {
          const fill = add(id);
          [fill.geometry, fill.material] = [FILL, m.plan === 'eau' ? this.looks.obsidienne.mat : m.plan === 'lait' ? this.works.mie : this.looks.resine.mat];
          if (m.plan === 'lait') fill.userData.kin = FARE.lait;
        }
        return true;
      }
      case 'pate':
      case 'pain':
      case 'fromage': {
        const o = add(Object.keys(m.content)[0] as BaseId);
        [o.geometry, o.material] = [m.plan === 'pain' ? LOAF : m.plan === 'pate' ? DOUGH : CHEESE, this.works.mie];
        o.userData.kin = FARE[m.plan];
        return true;
      }
      case 'outre':
        add(pick('peau', 'toile', 'fougere', 'plume')).geometry = SKIN_BAG;
        add(pick('liane', 'peau')).geometry = SKIN_TIES;
        return true;
      case 'faucille': {
        shaft(0.3, -0.2);
        // Deux lames l'une au bout de l'autre, en croissant.
        const inner = head(0.05, 1.05, 0.34, 0.62), outer = head(0.2, 1.15, 0.3, 0.55);
        inner.rotation.y = 0.55;
        inner.position.set(0.06, 0.02, -0.05);
        outer.rotation.y = -0.35;
        outer.position.set(0.22, 0.02, -0.06);
        for (const x of [-0.09, -0.04]) wrap(x, 0.12);
        return true;
      }
      case 'conduite':
        for (const z of [-0.05, 0.05]) shaft(1.5, 0, z).scale.set(1.5, 1.7, 1.7);
        shaft(1.2, 0, 0).position.y = 0.09;
        return true;
      case 'citerne': {
        for (const z of [-0.16, 0.16]) shaft(1.3, 0, z);
        const roll = add(pick('toile', 'peau', 'fougere', 'plume'));
        roll.scale.set(1.3, 2, 0.6);
        roll.position.y = 0.05;
        const seal = add(pick('resine', 'graisse'));
        seal.scale.setScalar(0.8);
        seal.position.set(0.2, 0.14, 0);
        return true;
      }
      case 'roue':
      case 'enclos':
        for (let i = 0; i < (m.plan === 'roue' ? 2 : 3); i++) {
          const c = add(pick('bois', 'bambou', 'os'));
          c.geometry = SMALL_LATTICE;
          c.position.y = i * 0.07;
          c.rotation.y = i * 0.14 - 0.1;
        }
        if (m.plan === 'roue') shaft(1.15).position.y = 0.17;
        for (const x of [-0.3, 0.3]) wrap(x, 0.3).position.y = 0.16;
        return true;
      case 'reverbere': {
        shaft(1.5, -0.1);
        const frame = add(pick('bois', 'bambou', 'os')), shade = add(pick('toile', 'peau', 'fougere', 'plume'));
        [frame.geometry, shade.geometry, shade.material] = [LANTERN, SHADE, this.works.veille];
        for (const o of [frame, shade]) o.position.set(0.1, 0.09, 0);
        return true;
      }
      case 'moulecru':
      case 'moule':
      case 'coulee': {
        const block = add('argile'), bits = METALS.filter((id) => m.content[id]);
        block.geometry = MOULD;
        if (m.plan !== 'moulecru') block.material = this.works.cuite;
        if (m.plan === 'coulee') for (let i = 0; i < 3; i++) {
          const id = bits[i % bits.length] ?? 'cuivre', bit = add(id);
          bit.scale.setScalar(id === 'fer' ? 0.9 : id === 'cuivre' ? 0.3 : 0.55);
          bit.position.set((i - 1) * 0.02, 0.035 + i * 0.012, 0.06 - i * 0.07);
          bit.rotation.y = i * 1.9;
        }
        return true;
      }
      case 'fonte': {
        const blade = add(pick(...METALS));
        blade.geometry = CAST;
        metal(blade);
        blade.rotation.x = -Math.PI / 2;
        blade.position.y = 0.014;
        return true;
      }
      case 'cognee': {
        shaft(0.82);
        const blade = add(pick(...METALS));
        blade.geometry = CAST;
        metal(blade);
        blade.scale.setScalar(1.25);
        blade.position.set(0.33, 0.055, 0);
        wrap(0.29, 0.21);
        return true;
      }
      case 'pic': {
        shaft(0.92);
        // Deux pointes opposées, à peine courbées vers le manche.
        for (const side of [-1, 1]) {
          const point = add(pick(...METALS));
          point.geometry = CAST;
          metal(point);
          point.scale.set(0.42, 1.5, 1.7);
          point.rotation.set(side > 0 ? 0 : Math.PI, 0, side > 0 ? 0.16 : -0.16);
          point.position.set(0.4, 0.04 + side * 0.13, 0);
        }
        wrap(0.36, 0.22);
        return true;
      }
      case 'soufflet':
        for (const [k, geo] of BELLOWS) {
          const part = add(k === 'bois' ? pick('bois', 'bambou', 'os') : pick('peau', 'toile', 'fougere', 'plume'));
          part.geometry = geo;
        }
        return true;
      case 'houe': {
        shaft(0.95);
        // Deux lames de travers, côte à côte, tournées vers le sol.
        for (const side of [-1, 1]) {
          const blade = head(0.42, 0.3, 1.5, 0.75);
          blade.rotation.z = -0.25;
          blade.position.set(0.41, 0.06, side * 0.045);
        }
        wrap(0.38, 0.2);
        return true;
      }
      case 'pelle': {
        shaft(0.62, -0.38);
        shaft(0.62, 0.08);
        // Un fer large et plat, dans l'axe du manche.
        const blade = head(0.5, 1.5, 0.42, 1.55);
        blade.position.y = 0.022;
        wrap(0.33, 0.2);
        wrap(-0.18, 0.16);
        return true;
      }
      case 'panier': {
        add(pick('liane', 'peau')).geometry = PANNIER;
        add(pick('bois', 'bambou', 'os')).geometry = HANDLE;
        return true;
      }
      case 'fanal': {
        add(pick('bois', 'bambou', 'os')).geometry = LANTERN;
        const shade = add(pick('toile', 'peau', 'fougere', 'plume'));
        [shade.geometry, shade.material] = [SHADE, this.works.lampe];
        return true;
      }
      case 'fumoir': {
        const rack = add(pick('bois', 'bambou', 'os'));
        rack.geometry = SMALL_LATTICE;
        for (let i = 0; i < 2; i++) {
          const c = add(pick('fougere', 'peau', 'toile', 'plume'));
          c.position.set(i * 0.5 - 0.25, 0.07, 0);
          c.rotation.y = i * 1.4;
        }
        return true;
      }
      case 'bottes':
        add(pick('peau', 'toile', 'fougere', 'plume')).geometry = BOOTS;
        add(pick('liane', 'peau')).geometry = LACES;
        return true;
      case 'longuevue':
        add(pick('peau', 'toile', 'fougere', 'plume')).geometry = TUBE;
        add(pick('liane', 'peau')).geometry = BANDS;
        add('loupe').geometry = EYES;
        return true;
      case 'nasse':
        add(pick('bambou', 'bois')).geometry = BASKET;
        return true;
      case 'coupecoupe': {
        shaft(0.52, -0.2);
        // Deux lames bout à bout, le tranchant vers l'avant.
        for (const [x, long] of [[0.14, 1.15], [0.35, 1.3]]) {
          const blade = head(x, long, 0.34, 1);
          blade.rotation.x = 0.16;
        }
        for (const x of [0, 0.05]) wrap(x, 0.13);
        return true;
      }
      case 'parure': {
        const cord = add(pick('liane', 'peau', 'toile'));
        cord.geometry = LOOP;
        for (let i = 0; i < 5; i++) {
          const a = (i - 2) * 0.42 + Math.PI / 2, bead = add(pick('nacre', 'os', 'silex', 'pierre'));
          bead.scale.setScalar(m.content.nacre ? 0.3 - Math.abs(i - 2) * 0.05 : 0.2);
          bead.position.set(Math.cos(a) * 0.15, 0.012, Math.sin(a) * 0.15);
          bead.rotation.y = -a;
        }
        return true;
      }
      default:
        return false;
    }
  }

  /** `from` : point d'où l'objet tombe ; sans lui, il est déjà au sol. */
  drop(matter: Matter, x: number, z: number, natural = false, growing = false, from?: THREE.Vector3, rest?: number): Pickup {
    const object = this.mesh(matter);
    const home = new THREE.Vector3(x, this.groundAt(x, z, 1.6, rest), z);
    object.position.copy(home);
    object.rotation.y = (x * 12.9 + z * 78.2) % 6.28;
    this.group.add(object);
    const p: Pickup = { matter, object, home, lift: 0, grow: growing ? 0.01 : 1, natural, afloat: false, away: 0, dim: false, fall: null };
    if (from) {
      p.fall = { from: from.clone(), t: 0, seconds: 0.28 + 0.16 * Math.max(0, from.y - home.y) };
      object.position.copy(from);
    }
    object.scale.setScalar(p.grow);
    this.pickups.push(p);
    return p;
  }

  /** Rocher que touche une bille de rayon `r` : de combien elle y entre, et par où elle en sort. */
  rockTouch(p: THREE.Vector3, r: number): { deep: number; n: THREE.Vector3 } | null {
    const hit = this.rocks.closestPointToPoint(p, undefined, 0, r);
    if (!hit) return null;
    return { deep: r - hit.distance, n: p.clone().sub(hit.point).normalize() };
  }

  /** Tablier d'un ponton, s'il y en a un là. */
  planks: (x: number, z: number) => number | null = () => null;

  /** Plancher d'une construction, sous une hauteur donnée. */
  floors: (x: number, z: number, from: number) => number | null = () => null;

  /** Sol, dessus de rocher, ponton ou pont de l'épave ; `above` : hauteur d'où l'on sonde. `from` : compter aussi les planchers, sous cette hauteur. */
  groundAt(x: number, z: number, above = 1.6, from?: number): number {
    const floor = from === undefined ? null : this.floors(x, z, from);
    if (floor !== null) return Math.max(floor, heightAt(x, z));
    const deck = deckAt(x, z) ?? this.planks(x, z);
    if (deck !== null) return deck;
    const ground = heightAt(x, z);
    const hit = this.rocks.raycastFirst(new THREE.Ray(new THREE.Vector3(x, ground + above, z), new THREE.Vector3(0, -1, 0)), THREE.DoubleSide);
    return hit ? Math.max(ground, hit.point.y) : ground;
  }

  private scatter(): void {
    const rand = rng(2024);
    const fill = (id: BaseId, n: number, spot: () => [number, number]) => {
      for (let i = 0, tries = 0; i < n && tries < 900; tries++) {
        const [x, z] = spot();
        const ground = heightAt(x, z);
        const buried = this.groundAt(x, z) > ground + 0.05;
        if (ground < 0.12 || buried || this.trunks.some((t) => Math.hypot(t.x - x, t.z - z) < t.radius + 0.12) || this.pickups.some((p) => Math.hypot(p.home.x - x, p.home.z - z) < 1.1)) continue;
        this.drop(BASES[id], x, z, true);
        i++;
      }
    };
    const beach = (near: number, far: number) => (): [number, number] => {
      const x = (rand() - 0.5) * 44;
      return [x, shoreZ(x) - near - rand() * (far - near)];
    };
    const inland = (near: number, far: number, wide = 50) => (): [number, number] => {
      const x = (rand() - 0.5) * wide;
      return [x, shoreZ(x) - near - rand() * (far - near)];
    };
    const byTree = (near: number, far: number) => (): [number, number] => {
      const t = TREES[Math.floor(rand() * TREES.length)], a = rand() * 6.28, d = near + rand() * (far - near);
      return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
    };
    fill('silex', 9, beach(4, 24));
    fill('argile', 7, beach(1.8, 5));
    fill('fougere', 16, inland(15, 34));
    fill('baies', 12, inland(17, 36));
    fill('resine', 6, byTree(0.5, 1.3));
    fill('pierre', 16, beach(5, 22));
    fill('bois', 14, beach(4, 16));
    fill('algue', 9, beach(2, 5));
    // Les lianes poussent au pied des arbres.
    fill('liane', 13, byTree(0.7, 3));
    // Et sous la jungle, où l'on trouve de quoi bâtir sans redescendre à la plage.
    const wild = this.trunks.filter((t) => t.species !== 'pin' && t.species !== 'palmier');
    const deep = (near: number, far: number) => (): [number, number] => {
      const t = wild[Math.floor(rand() * wild.length)], a = rand() * 6.28, d = near + rand() * (far - near);
      return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
    };
    if (!wild.length) return;
    fill('liane', 14, deep(0.6, 2));
    fill('bois', 12, deep(0.7, 3));
    fill('fougere', 12, deep(0.6, 3));
    fill('baies', 12, deep(1, 3.5));
  }

  /** La grande île : à chaque milieu ses matières. Pas de résine ni d'épave ici, il faut retourner les chercher. */
  private spread(): void {
    const rand = rng(3030);
    const fill = (id: BaseId, n: number, spot: () => [number, number], fits: (h: number, x: number, z: number) => boolean = () => true, low = 0.12, apart = 1.6) => {
      for (let i = 0, tries = 0; i < n && tries < n * 70; tries++) {
        const [x, z] = spot(), h = heightAt(x, z);
        if (h < low || !fits(h, x, z) || slopeAt(x, z) > 0.75 || this.groundAt(x, z) > h + 0.05) continue;
        if (this.trunks.some((t) => Math.hypot(t.x - x, t.z - z) < t.radius + 0.15) || this.pickups.some((p) => Math.hypot(p.home.x - x, p.home.z - z) < apart)) continue;
        this.drop(BASES[id], x, z, true);
        i++;
      }
    };
    const round = (at: { x: number; z: number }, near: number, far: number) => (): [number, number] => {
      const a = rand() * 6.283, r = Math.sqrt(near * near + rand() * (far * far - near * near));
      return [at.x + Math.sin(a) * r, at.z + Math.cos(a) * r];
    };
    const beach = (near: number, far: number) => (): [number, number] => {
      const x = LAGOON.x + (rand() - 0.5) * 84;
      return [x, shoreZ(x) - near - rand() * (far - near)];
    };
    const bank = (): [number, number] => [rand() * 60 - 6, rand() * 88 - 8];
    const foot = (kinds: readonly string[], near: number, far: number) => {
      const some = this.trunks.filter((t) => kinds.includes(t.species));
      return (): [number, number] => {
        const t = some[Math.floor(rand() * some.length)] ?? LAGOON, a = rand() * 6.283, d = near + rand() * (far - near);
        return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
      };
    };
    const jungle = foot(['geant', 'arborescente'], 0.7, 3);
    // Au bord de la vase, là où la mer sèche ; dans le lagon, sous un mètre d'eau.
    fill('sel', 13, round(MANGROVE, 4, MANGROVE.radius + 5), (h) => h < 0.75, 0.1);
    fill('nacre', 14, round(LAGOON, 8, LAGOON.wide), (h, x, z) => h < -0.3 && Math.abs(z - LAGOON.z) < LAGOON.deep && Math.abs(x) < LAGOON.wide, -1.25, 3);
    fill('obsidienne', 9, round(VOLCANO, 1, VOLCANO.rim), undefined, 12, 2.5);
    fill('obsidienne', 7, round(VOLCANO, VOLCANO.rim, 44), (h) => h > 5, 5, 4);
    // Pierres vertes : ce que la montagne a laissé suinter, autour du cône.
    fill('minerai', 9, round(VOLCANO, VOLCANO.rim, 40), (h) => h > 7, 7, 4);
    fill('minerai', 7, round(VOLCANO, 40, 66), (h) => h > 2, 2, 5);
    fill('igname', 20, round(PLAIN, 6, PLAIN.radius), (h, x, z) => h > 1.6 && h < 9 && Math.hypot(x - HEARTH.x, z - HEARTH.z) > 7, 1.6, 3);
    fill('bambou', 14, foot(['bambou'], 0.7, 2.2));
    fill('argile', 14, bank, (h, x, z) => h < 1.1 && river(x, z)[0] < 11);
    fill('algue', 9, round(RUINS, 1, RUINS.radius), undefined, 1);
    fill('bois', 14, beach(3, 14));
    fill('bois', 26, jungle);
    fill('pierre', 12, beach(5, 20));
    fill('pierre', 18, round(VOLCANO, 24, 60), (h) => h < 16);
    fill('silex', 10, bank, (h, x, z) => h < 2 && river(x, z)[0] < 14);
    fill('liane', 26, jungle);
    fill('liane', 6, foot(['paletuvier', 'palmier'], 0.6, 2));
    fill('fougere', 24, jungle);
    fill('baies', 20, jungle);
  }

  /** Une île lointaine : un fonds commun, ce que son visage y ajoute, et ce qui ne vient que là. */
  private forage({ face, shift, kin }: Far): void {
    const rand = rng(shift + 11), { x: hx, z: hz, radius: rim } = heart();
    const fill = (id: BaseId, n: number, spot: () => [number, number], fits: (h: number, x: number, z: number) => boolean = () => true, low = 0.12, apart = 1.6) => {
      const own = kin.find((k) => id in k.content);
      for (let i = 0, tries = 0; i < n && tries < n * 90; tries++) {
        const [x, z] = spot(), h = heightAt(x, z);
        if (h < low || !fits(h, x, z) || slopeAt(x, z) > 0.75 || this.groundAt(x, z) > h + 0.05) continue;
        if (this.trunks.some((t) => Math.hypot(t.x - x, t.z - z) < t.radius + 0.15) || this.pickups.some((p) => Math.hypot(p.home.x - x, p.home.z - z) < apart)) continue;
        // Une sur deux est d'ici.
        const native = !!own && i % 2 === 0;
        this.drop(native ? own : BASES[id], x, z, true).native = native;
        i++;
      }
    };
    const wide = isle.reach, anywhere = (): [number, number] => [(rand() - 0.5) * 2 * wide, (rand() - 0.5) * 2 * wide];
    const beach = (near: number, far: number) => (): [number, number] => {
      const x = (rand() - 0.5) * 64;
      return [x, shoreZ(x) - near - rand() * (far - near)];
    };
    const foot = (kinds: readonly string[], near: number, far: number) => {
      const some = this.trunks.filter((t) => kinds.includes(t.species));
      return some.length < 4 ? anywhere : (): [number, number] => {
        const t = some[Math.floor(rand() * some.length)], a = rand() * 6.283, d = near + rand() * (far - near);
        return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
      };
    };
    const wood = foot(['geant', 'arborescente', 'palmier'], 0.7, 3), high = (h: number) => h > 2.2, away = (x: number, z: number) => Math.hypot(x - hx, z - hz) - rim;
    const MORE: Record<Face, () => void> = {
      foret: () => {
        fill('liane', 16, wood); fill('bois', 16, wood); fill('fougere', 12, wood); fill('baies', 14, wood); fill('resine', 9, foot(['geant'], 0.5, 1.4));
      },
      dent: () => {
        fill('pierre', 18, anywhere, high); fill('silex', 13, anywhere, high); fill('fougere', 10, wood); fill('resine', 4, foot(['geant'], 0.5, 1.4));
      },
      croissant: () => {
        fill('obsidienne', 15, anywhere, (h, x, z) => h > 1.5 && away(x, z) < 26, 1.5, 3); fill('minerai', 9, anywhere, (_h, x, z) => away(x, z) < 34, 1.5, 4);
        fill('igname', 9, anywhere, (h) => h > 1.6 && h < 9, 1.6, 3); fill('pierre', 14, anywhere, high); fill('sel', 6, anywhere, (h) => h < 0.7);
      },
      table: () => {
        fill('igname', 22, anywhere, (h) => h > 7, 7, 3); fill('silex', 10, anywhere, high); fill('fougere', 14, anywhere, high); fill('baies', 10, anywhere, high); fill('bambou', 7, foot(['bambou'], 0.7, 2.2));
      },
      atoll: () => {
        fill('nacre', 20, anywhere, (h, x, z) => h < -0.3 && calm(x, z) > 0.6, -1.25, 3); fill('sel', 9, anywhere, (h) => h < 0.7); fill('algue', 10, anywhere, (h) => h < 0.9); fill('bois', 10, foot(['palmier'], 0.7, 3));
      },
      marais: () => {
        const wet = (h: number, x: number, z: number) => h < 1.2 && calm(x, z) > 0.5;
        fill('argile', 16, anywhere, wet); fill('bambou', 20, foot(['bambou'], 0.7, 2.2)); fill('algue', 10, anywhere, wet); fill('liane', 8, foot(['paletuvier'], 0.6, 2)); fill('igname', 6, anywhere, (h) => h > 1.6, 1.6, 3); fill('sel', 4, anywhere, (h) => h < 0.6);
      },
    };
    MORE[face]();
    fill('bois', 13, beach(3, 14));
    fill('bois', 8, wood);
    fill('pierre', 10, beach(4, 18));
    fill('silex', 5, beach(3, 16));
    fill('algue', 5, beach(1.5, 4));
    fill('argile', 5, beach(1.8, 6));
    fill('liane', 12, wood);
    fill('fougere', 8, wood);
    fill('baies', 8, wood);
  }

  /** Ce que l'épave a lâché, retenu contre la coque par le ressac. */
  private flotsam(): void {
    const ids: BaseId[] = ['toile', 'cuivre', 'toile', 'cuivre', 'bois'];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2, side = Math.cos(a) * 7.7 - 1.7, along = Math.sin(a) * 20;
      const c = Math.cos(WRECK.yaw), s = Math.sin(WRECK.yaw);
      const p = this.drop(BASES[ids[i % ids.length]], WRECK.x + side * c + along * s, WRECK.z - side * s + along * c, true);
      p.afloat = true;
      p.home.y = 0;
    }
  }

  /** Objet visé : le plus proche du centre de l'écran, à portée de main. */
  target(eye: THREE.Vector3, forward: THREE.Vector3): Pickup | null {
    const to = new THREE.Vector3();
    let best: Pickup | null = null, score = 0.72;
    for (const p of this.pickups) {
      if (p.away > 0) continue;
      to.copy(p.object.position).sub(eye);
      const flat = Math.hypot(to.x, to.z);
      if (flat > REACH || Math.abs(to.y) > 3.2) continue;
      const aim = to.normalize().dot(forward) + (1 - flat / REACH) * 0.08;
      if (aim > score) {
        score = aim;
        best = p;
      }
    }
    return best;
  }

  /** Comme `collect`, mais on voit l'objet rejoindre la main. */
  fetch(p: Pickup): Matter {
    const object = this.mesh(p.matter);
    object.position.copy(p.object.position);
    object.quaternion.copy(p.object.quaternion);
    this.group.add(object);
    this.fetched.push({ object, from: object.position.clone(), t: 0 });
    return this.collect(p);
  }

  collect(p: Pickup): Matter {
    if (p.natural) {
      p.away = RESPAWN;
      p.object.visible = false;
    } else {
      this.group.remove(p.object);
      this.pickups.splice(this.pickups.indexOf(p), 1);
    }
    return p.matter;
  }

  /** Une matière brute se dessine avec ses semblables ; ce qui est assemblé, teinté ou trop nombreux, tout seul. */
  private muster(p: Pickup): void {
    const [mesh, more] = p.object.children as THREE.Mesh[], kin = this.herds.find((h) => h.geometry === mesh?.geometry && h.material === mesh.material);
    if (!kin || more || mesh.userData.kin) return;
    p.object.updateMatrixWorld();
    this.ball.center.copy(p.object.position);
    mesh.visible = !kin.herd.put(mesh.matrixWorld, !this.camera || this.frustum.intersectsSphere(this.ball), !p.dim);
  }

  /** Un nouvel âge : ce qui est loin du joueur a changé quand il y revient ; le reste changera en repoussant. */
  turnOver(eye: THREE.Vector3, away: number): void {
    this.pickups.forEach((p, i) => {
      if (p.natural && p.home.distanceTo(eye) >= away) this.renew(p, i);
    });
  }
  private renew(p: Pickup, i: number): void {
    if (p.native) return;
    const now = this.wild(BASES[Object.keys(p.matter.content)[0] as BaseId], i);
    if (now.key === p.matter.key) return;
    const object = this.mesh(now);
    object.position.copy(p.object.position);
    object.rotation.copy(p.object.rotation);
    object.visible = p.object.visible;
    this.group.remove(p.object);
    this.group.add(object);
    Object.assign(p, { matter: now, object, dim: false });
  }

  /** L'emprise au sol de ce qui y est posé, pour l'ombre qui l'y attache. */
  *feet(): Generator<Foot> {
    for (const p of this.pickups) {
      if (p.away > 0 || p.dim || p.afloat || !p.object.visible) continue;
      let size = this.spans.get(p.object);
      if (!size) this.spans.set(p.object, (size = new THREE.Box3().setFromObject(p.object).getSize(new THREE.Vector3())));
      yield { x: p.object.position.x, z: p.object.position.z, w: size.x * 0.5 + 0.07, d: size.z * 0.5 + 0.07, yaw: 0, y: p.home.y, soft: p.grow * (1 - Math.min(1, p.lift / 2)) };
    }
  }

  update(dt: number, eye: THREE.Vector3, target: Pickup | null, now: number, sea: (x: number, z: number) => number): void {
    for (let i = this.fetched.length - 1; i >= 0; i--) {
      const f = this.fetched[i];
      f.t += dt / 0.26;
      f.object.position.lerpVectors(f.from, POCKET.copy(eye).setY(eye.y - 0.55), Math.min(1, f.t * f.t));
      f.object.scale.setScalar(1 - 0.55 * Math.min(1, f.t));
      if (f.t < 1) continue;
      this.group.remove(f.object);
      this.fetched.splice(i, 1);
    }
    for (const { herd } of this.herds) herd.clear();
    if (this.camera) this.frustum.setFromProjectionMatrix(LENS.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse), this.camera.coordinateSystem);
    for (const [i, p] of this.pickups.entries()) {
      if (p.away > 0) {
        p.away -= dt * this.haste * this.vigour;
        // Jamais sous les yeux du joueur.
        if (p.away <= 0 && p.home.distanceTo(eye) < 12) p.away = 5;
        if (p.away > 0) continue;
        p.away = 0;
        if (p.natural) this.renew(p, i);
      }
      // Trop petit pour se voir de loin.
      const far = p.home.distanceTo(eye);
      p.object.visible = far < (p.afloat ? 70 : SIGHT);
      if (far > SHADED !== p.dim) {
        p.dim = !p.dim;
        p.object.traverse((o) => {
          o.castShadow = !p.dim;
          o.layers.set(p.dim ? DETAIL : 0);
        });
      }
      if (!p.object.visible) continue;
      p.grow = Math.min(1, p.grow + dt * 0.7);
      p.lift = Math.max(0, p.lift - dt);
      const hover = Math.min(1, p.lift / 2);
      p.object.position.y = (p.afloat ? Math.max(heightAt(p.home.x, p.home.z) + 0.02, (far < 60 ? sea : seaAt)(p.home.x, p.home.z) + 0.05) : p.home.y) + hover * (1.1 + 0.25 * Math.sin(now * 1.4 + p.home.x));
      if (hover > 0) p.object.rotation.y += dt * 0.5;
      if (p.fall) {
        // Il tombe, rebondit une fois, et se pose.
        const { from, seconds } = p.fall, t = (p.fall.t += dt / seconds), k = Math.min(1, t);
        p.object.position.set(from.x + (p.home.x - from.x) * k, p.home.y + (from.y - p.home.y) * (1 - k * k) + (t > 1 ? 0.09 * Math.sin(Math.min(1, (t - 1) / 0.6) * Math.PI) : 0), from.z + (p.home.z - from.z) * k);
        const spin = Math.max(0, 1.6 - t);
        p.object.rotation.x = spin * 1.3;
        p.object.rotation.z = spin * 0.9;
        if (t >= 1.6) p.fall = null;
      }
      p.object.scale.setScalar(p.grow * (p === target ? 1.06 + 0.04 * Math.sin(now * 5) : 1));
      this.muster(p);
    }
    for (const { herd } of this.herds) herd.settle();
  }
}
