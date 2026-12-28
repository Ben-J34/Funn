import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, floor, fract, mix, mod, positionGeometry, saturation, select, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { fbm, rng } from '../core/noise';
import { KIND, unpackSpot, walker, type Crop } from './crop';
import { filtered, throughLight, toView, windSway } from './materials';
import { WORLD_SIZE, beachMask, jungle, meadow } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';
import { brumes, grassy, pluies, rousse } from './year';
import type { Ground } from './zones';

/** Cases de la planche des herbes (`tools/herbes.py`), rangée du haut puis rangée du bas. */
export const HERB = { gazon: 0, folle: 1, epis: 2, jonc: 3, pourpre: 4, jaune: 5, large: 6, debris: 7 } as const;
const COLUMNS = 4;

const spun = (v: N, turn: N): N => vec3(v.x.mul(cos(turn)).add(v.z.mul(sin(turn))), v.y, v.z.mul(cos(turn)).sub(v.x.mul(sin(turn))));

/** Place d'une case dans la planche ; `at` : 0 à 1 dans la case, le pied en bas. */
const cellOf = (kind: N, at: N): N => vec2(mod(kind, COLUMNS).add(at.x).div(COLUMNS), float(1).sub(floor(kind.div(COLUMNS))).add(at.y).div(2));

/**
 * Herbes mêlées : gazon, folle avoine, joncs, fleurs. Des touffes photographiées sur des cartes croisées,
 * qui donnent la masse et la couleur ; les brins modelés de `grassCrop` les complètent au premier plan.
 */
export function herbCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const pos: number[] = [], index: number[] = [], rich = q.smallShadows, STEPS = 1;
  for (let k = 0; k < (rich ? 3 : 2); k++) {
    const a = (k * Math.PI) / (rich ? 3 : 2) + 0.3, base = pos.length / 3;
    for (let s = 0; s <= STEPS; s++) for (const side of [-0.5, 0.5]) pos.push(Math.cos(a) * side, s / STEPS, Math.sin(a) * side);
    for (let s = 0; s < STEPS; s++) index.push(base + s * 2, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry(), across: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) across.push(i % 2, pos[i * 3 + 1]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(across, 2));
  geometry.setIndex(index);

  const range = q.herbRange, material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 1, specularIntensity: 0.1, alphaTest: 0.36, alphaToCoverage: true });
  const { at: foot, size, kind: sown, turn, thin } = unpackSpot(range), at: N = attribute('uv', 'vec2');
  const own: N = fract(foot.x.mul(5.31).add(foot.z.mul(3.17))).toVertexStage();
  // Aux pluies, une part du gazon se couvre de fleurs jaunes.
  const kind: N = select(sown.lessThan(0.5).and(own.lessThan(pluies.mul(0.16))), float(HERB.jaune), sown);
  // Une finesse de moins que la normale : de loin, les brins restent des brins.
  const shot: N = (texture(tex.herbs, cellOf(kind, at)) as N).bias(-0.12).toVar();
  // Teinte par plaques et par touffe ; le pied, serré contre les autres, est dans l'ombre.
  const patch: N = (texture(tex.noise, foot.xz.mul(0.023)) as N).r.toVertexStage(), deep: N = smoothstep(-0.05, 0.6, at.y).mul(0.78).add(0.22);
  // Les blonds et les fleurs varient d'une touffe à l'autre : paille, roux, fané.
  const faded: N = select(kind.greaterThan(3.5), own.mul(0.35).add(0.36), float(0.62));
  const flower: N = kind.greaterThan(3.5).and(kind.lessThan(5.5));
  const plain: N = saturation(shot.rgb, faded).mul(mix(vec3(0.6, 0.72, 0.4), vec3(0.92, 0.85, 0.62), smoothstep(0.35, 0.65, patch).mul(0.6).add(own.mul(0.4)))).mul(deep).mul(select(kind.greaterThan(0.5).and(kind.lessThan(2.5)), float(0.8), float(1))).toVar();
  // Une fleur garde sa couleur ; c'est sa taille qui suit la saison.
  const tone: N = select(flower, plain, grassy(plain, own, at.y)).toVar();
  material.colorNode = vec4(tone, shot.a);
  // La lumière du sol, à peine tournée par carte : les deux faces sont éclairées pareil, sans scintiller.
  material.normalNode = toView((spun(vec3((positionGeometry as N).x, 1.1, (positionGeometry as N).z), turn) as N).toVertexStage().normalize());
  // Entre les tiges, la lumière rebondit : l'ombre d'une prairie reste verte.
  material.emissiveNode = throughLight(tone, at.y.mul(0.9)).add(tone.mul(filtered).mul(0.8));
  material.positionNode = Fn(() => {
    // Les hautes tiges sont élancées, le gazon s'étale.
    const slim: N = select(kind.lessThan(0.5), float(1.25), select(kind.lessThan(3.5), float(0.85), float(1))), g: N = positionGeometry;
    const wide: N = slim.mul(thin.mul(0.5).add(0.5)), full: N = select(flower, float(1).add(pluies.mul(0.3)).sub(brumes.mul(0.75)).sub(rousse.mul(0.3)), float(1).sub(brumes.mul(0.18)).add(pluies.mul(0.12)));
    const local: N = spun(g.mul(vec3(wide, 1, wide)), turn).mul(size).mul(full).toVar(), lever: N = g.y.mul(g.y).toVar();
    local.addAssign(windSway(lever, 0.17, turn, foot).mul(size));
    const off: N = foot.add(local).sub(walker), d: N = off.xz.length().max(0.05).toVar();
    const press: N = smoothstep(0.75, 0.12, d).mul(smoothstep(1.2, 0.4, foot.y.sub(walker.y).abs())).mul(lever).toVar();
    local.addAssign(vec3(off.x.div(d).mul(press).mul(0.32), press.mul(local.y).mul(-0.7), off.z.div(d).mul(press).mul(0.32)));
    return foot.add(local);
  })() as N;

  return {
    geometry, material, tries: Math.round(q.herbs * 100), range, shadow: rich, sink: 0.07,
    sow(x, z, r) {
      const h = ground.at(x, z), dense = meadow(x, z, h), slope = ground.slope(x, z);
      if (slope > 0.85) return 0;
      // En lisière, l'herbe se fait courte et rare : elle se fond dans le sable au lieu d'y dresser un mur.
      const lush = Math.min(1, Math.max(0, (dense - 0.03) / 0.55)), pick = r(), big = (0.62 + r() * 0.72) * (jungle(x, z, h) > 0.3 ? 1 : 0.38 + 0.62 * lush), of = (kind: number, size: number) => kind * KIND + size * big;
      // Les joncs ourlent les eaux calmes.
      if (h > 0.25 && h < 1.5 && beachMask(x, z) < 0.25) return pick < 0.4 ? of(HERB.jonc, 0.95) : 0;
      if (jungle(x, z, h) > 0.3) return pick < 0.05 ? of(HERB.large, 0.42) : pick < 0.14 ? of(HERB.gazon, 0.42) : 0;
      if (dense < 0.03 + r() ** 1.4 * 0.75) return 0;
      // Le gazon photographié est trop serré pour pousser seul : à la limite du sable, quelques brins longs et fins.
      if (lush < 0.5) return pick < 0.5 ? 0 : pick < 0.8 ? of(HERB.folle, 0.66) : of(HERB.jonc, 0.62);
      const bloom = fbm(x * 0.085, z * 0.085, 92, 2), gold = fbm(x * 0.055, z * 0.055, 91, 3);
      if (bloom > 0.27 && lush > 0.5 && pick < 0.03) return of(HERB.pourpre, 0.72);
      if (bloom < -0.18 && pick < 0.12) return of(HERB.jaune, 0.46);
      // Par grandes plaques : ici les herbes blondes montées en graine, là un gazon vert semé de joncs.
      if (gold > 0.03 + (r() - 0.5) * 0.12) return pick < 0.24 ? of(HERB.folle, 0.78) : pick < 0.36 ? of(HERB.epis, 0.8) : of(HERB.gazon, 0.6);
      return pick > 0.965 ? of(HERB.jonc, 0.9) : pick > 0.92 ? of(HERB.large, 0.36) : pick > 0.84 ? of(HERB.folle, 0.7) : of(HERB.gazon, 0.54);
    },
  };
}

/** Feuilles tombées et brindilles, posées sur le sol qu'elles épousent. */
export function litterCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const rand = rng(404), pos: number[] = [], heart: number[] = [], cell: number[] = [], index: number[] = [], many = q.smallShadows ? 8 : 4;
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996 + rand(), r = 0.08 + 0.5 * Math.sqrt(i / many), cx = Math.cos(a) * r, cz = Math.sin(a) * r, turn = rand() * 6.283, twig = i % 4 === 3;
    const half = twig ? 0.13 + rand() * 0.1 : 0.05 + rand() * 0.035, curl = twig ? 0 : 0.35 + rand() * 0.9, tilt = (rand() - 0.5) * 0.5, base = pos.length / 3, u = i % 2, v = twig || i % 4 === 2 ? 0 : 1;
    for (const s of [-1, 0, 1]) for (const t of [-1, 1]) {
      const x = s * half, z = t * half;
      pos.push(cx + x * Math.cos(turn) - z * Math.sin(turn), 0.012 + Math.abs(s) * curl * half * 0.5 + (t + 1) * half * Math.abs(tilt), cz + x * Math.sin(turn) + z * Math.cos(turn));
      heart.push(cx, cz);
      cell.push((u + 0.5 + s * 0.48) / 2, (v + 0.5 + t * 0.48) / 2);
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('heart', new THREE.Float32BufferAttribute(heart, 2));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(cell, 2));
  geometry.setIndex(index);

  const range = q.detailRange * 0.6, material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, alphaTest: 0.5 });
  const { at: foot, size, turn } = unpackSpot(range), shot: N = texture(tex.herbs, cellOf(float(HERB.debris), attribute('uv', 'vec2'))) as N;
  const own: N = fract(foot.x.mul(7.7).add(foot.z.mul(2.9)).add((attribute('heart', 'vec2') as N).x.mul(31))).toVertexStage();
  const brown: N = saturation(shot.rgb, float(0.55)).mul(mix(vec3(0.42, 0.34, 0.28), vec3(1.25, 1, 0.8), own));
  material.colorNode = vec4(mix(brown, brown.mul(mix(vec3(1.55, 0.88, 0.45), vec3(1.7, 1.25, 0.6), own)), rousse.mul(0.8)), shot.a);
  material.normalNode = toView(vec3(0, 1, 0));
  // Une part des tas n'est là qu'à la saison rousse, et se défait sous les brumes.
  const late: N = fract(foot.x.mul(3.3).add(foot.z.mul(8.1))), shed: N = select(late.lessThan(0.6), float(1), smoothstep(late.sub(0.6), late.sub(0.4), rousse.max(brumes.mul(0.7))));
  const heightOf = (at: N): N => (texture(tex.height, at.div(WORLD_SIZE).add(0.5)) as N).level(0).r;
  material.positionNode = Fn(() => {
    const local: N = spun(positionGeometry, turn).mul(size).mul(shed).mul(rousse.mul(0.25).add(1)).toVar();
    return foot.add(local).add(vec3(0, heightOf(foot.xz.add(local.xz)).sub(heightOf(foot.xz)), 0));
  })() as N;
  return {
    geometry, material, tries: Math.round(q.litter * 165), range, shadow: false, sink: 0,
    sow(x, z, r) {
      const h = ground.at(x, z), dense = jungle(x, z, h);
      if (h < 1.6 || ground.slope(x, z) > 0.7 || r() > 0.12 + dense * 1.2 + Math.max(0, fbm(x * 0.1, z * 0.1, 95, 2)) * 1.4) return 0;
      return 0.75 + r() * 0.7;
    },
  };
}
