import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, floor, fract, mix, mod, positionGeometry, saturation, select, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import type { Quality } from '../core/quality';
import { leafShade } from '../core/renderer';
import { fbm, rng } from '../core/noise';
import { manner } from './drawn';
import { gustAt } from './gusts';
import { KIND, trodden, unpackSpot, walker, type Crop } from './crop';
import { carved, filtered, prairie, throughLight, toView, windSway } from './materials';
import { bladeTone, grassTone, through } from './painted';
import { WORLD_SIZE, beachMask, jungle, meadow } from './terrain';
import type { Textures } from './textures';
import type { N } from './tsl';
import { brumes, clarity, grassy, pluies, rousse } from './year';
import type { Ground } from './zones';

/** Cases de la planche des herbes (`tools/herbes.py`), rangée du haut puis rangée du bas. */
export const HERB = { gazon: 0, folle: 1, epis: 2, jonc: 3, pourpre: 4, jaune: 5, large: 6, debris: 7 } as const;
const COLUMNS = 4;
/** Clarté moyenne des quatre premières cases : à relever si la planche change. */
const MEAN = [0.16, 0.19, 0.25, 0.16];

const spun = (v: N, turn: N): N => vec3(v.x.mul(cos(turn)).add(v.z.mul(sin(turn))), v.y, v.z.mul(cos(turn)).sub(v.x.mul(sin(turn))));

/** Place d'une case dans la planche ; `at` : 0 à 1 dans la case, le pied en bas. */
const cellOf = (kind: N, at: N): N => vec2(mod(kind, COLUMNS).add(at.x).div(COLUMNS), float(1).sub(floor(kind.div(COLUMNS))).add(at.y).div(2));

/**
 * Herbes mêlées : gazon, folle avoine, joncs, fleurs. Des touffes photographiées sur des cartes croisées. Leur photo donne la forme
 * et le détail ; leur couleur est celle du sol en ce point (`prairie()`), si bien qu'elles s'y fondent au lieu de s'y découper.
 */
export function herbCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const pos: number[] = [], index: number[] = [], rich = q.smallShadows, STEPS = 2, cards = rich ? 3 : 2;
  for (let k = 0; k < cards; k++) {
    // Les cartes ne se croisent plus au milieu : chacune part d'un côté de la touffe et se penche vers le dehors.
    const a = (k * Math.PI * (rich ? 2 : 1)) / cards + 0.3, base = pos.length / 3, high = [1, 0.86, 0.93][k];
    for (let s = 0; s <= STEPS; s++) for (const side of [-0.5, 0.5]) {
      // Un peu resserrés au pied, les brins partent en éventail. Plus serrés, ils se casseraient au milieu de la carte.
      const t = s / STEPS, out = (rich ? 0.1 : 0.04) + 0.26 * t * t, w = side * (0.76 + 0.24 * t);
      pos.push(Math.cos(a) * w - Math.sin(a) * out, t * high, Math.sin(a) * w + Math.cos(a) * out);
    }
    for (let s = 0; s < STEPS; s++) index.push(base + s * 2, base + s * 2 + 1, base + s * 2 + 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
  }
  const geometry = new THREE.BufferGeometry(), across: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) across.push(i % 2, Math.floor((i % (STEPS * 2 + 2)) / 2) / STEPS);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(across, 2));
  geometry.setIndex(index);

  const range = q.herbRange, material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 1, specularIntensity: 0.1, alphaTest: 0.32, alphaToCoverage: true });
  material.contextNode = leafShade(q);
  const { at: foot, size, kind: sown, turn, thin } = unpackSpot(range), at: N = attribute('uv', 'vec2');
  const own: N = fract(foot.x.mul(5.31).add(foot.z.mul(3.17))).toVertexStage();
  // Aux pluies, une part du gazon se couvre de fleurs jaunes.
  const kind: N = select(sown.lessThan(0.5).and(own.lessThan(pluies.mul(0.16))), float(HERB.jaune), sown);
  // Une finesse de moins que la normale : de loin, les brins restent des brins.
  const shot: N = (texture(tex.herbs, cellOf(kind, at)) as N).bias(-0.12).toVar();
  const relief: N = (texture(tex.herbRelief, cellOf(kind, at)) as N).toVar();
  // Teinte par plaques et par touffe ; le pied, serré contre les autres, est dans l'ombre.
  const patch: N = (texture(tex.noise, foot.xz.mul(0.023)) as N).level(0).r.toVertexStage(), away: N = foot.xz.distance(walker.xz).div(range).toVertexStage();
  // De loin, une touffe trop sombre au pied ferait des taches : le contraste se retire.
  const deep: N = mix(smoothstep(-0.05, 0.62, at.y).mul(0.72).add(0.34), smoothstep(-0.1, 0.5, at.y).mul(0.4).add(0.6), smoothstep(0.15, 0.7, away));
  // Clarté de la photo rapportée à la moyenne de sa case : elle ne sert qu'à détailler la teinte de la prairie. De loin, elle s'efface.
  const field: N = (prairie(tex, foot.xz, 0) as N).mul(own.mul(0.36).add(0.84)).toVertexStage();
  const detail: N = mix(clarity(shot.rgb).div(select(kind.lessThan(0.5), float(MEAN[0]), select(kind.lessThan(1.5), float(MEAN[1]), select(kind.lessThan(2.5), float(MEAN[2]), float(MEAN[3]))))), float(1), smoothstep(0.25, 0.9, away).mul(0.55)), turf: N = kind.lessThan(3.5);
  // Les blonds et les fleurs varient d'une touffe à l'autre : paille, roux, fané.
  const faded: N = select(kind.greaterThan(3.5), own.mul(0.35).add(0.36), float(0.62));
  const flower: N = kind.greaterThan(3.5).and(kind.lessThan(5.5));
  const photo: N = saturation(shot.rgb, faded).mul(mix(vec3(0.6, 0.72, 0.4), vec3(0.92, 0.85, 0.62), smoothstep(0.35, 0.65, patch).mul(0.6).add(own.mul(0.4))));
  // Un reste de la couleur photographiée : les épis restent blonds, les brins secs aussi.
  const plain: N = tex.paint ? shot.rgb : select(turf, mix(photo.mul(0.62), field.mul(detail).mul(1.2), select(kind.greaterThan(1.5).and(kind.lessThan(2.5)), float(0.35), float(0.9))), photo).mul(deep);
  // La lumière du sol, à peine tournée par carte : les deux faces sont éclairées pareil, et aucune touffe ne s'arrondit en boule.
  // Chaque brin de la photo a ses deux versants, et ceux du fond restent dans l'ombre de ceux de devant.
  const { normal: blade, open } = carved((spun(vec3((positionGeometry as N).x.mul(0.35), 1, (positionGeometry as N).z.mul(0.35)), turn) as N).toVertexStage().normalize().toVar(), relief, at, mix(float(0.95), float(0.4), away));
  // Une fleur garde sa couleur ; c'est sa taille qui suit la saison.
  const tone: N = select(flower, plain, grassy(plain, own, at.y)).mul(tex.paint ? 1 : mix(smoothstep(0.5, 1, open).mul(0.72).add(0.42), float(1), away.mul(0.6))).toVar();
  material.colorNode = vec4(tone, shot.a);
  material.normalNode = toView(blade);
  // Entre les tiges, la lumière rebondit : l'ombre d'une prairie reste verte.
  material.emissiveNode = tex.paint ? through(tone, at.y.mul(0.5)) : throughLight(tone, at.y.mul(0.9)).add(tone.mul(filtered).mul(0.8));
  if (tex.paint) manner(material, 'feuille');
  material.positionNode = Fn(() => {
    // Les hautes tiges sont élancées, le gazon s'étale.
    const slim: N = select(kind.lessThan(0.5), float(1.25), select(kind.lessThan(3.5), float(0.85), float(1))), g: N = positionGeometry;
    const wide: N = slim.mul(thin.mul(0.5).add(0.5)), full: N = select(flower, float(1).add(pluies.mul(0.3)).sub(brumes.mul(0.75)).sub(rousse.mul(0.3)), float(1).sub(brumes.mul(0.18)).add(pluies.mul(0.12)));
    const local: N = spun(g.mul(vec3(wide, 1, wide)), turn).mul(size).mul(full).toVar(), lever: N = g.y.mul(g.y).toVar();
    local.addAssign(windSway(lever, 0.17, turn, foot).mul(size));
    const off: N = foot.add(local).sub(walker), d: N = off.xz.length().max(0.05).toVar();
    const press: N = smoothstep(0.75, 0.12, d).mul(smoothstep(1.2, 0.4, foot.y.sub(walker.y).abs())).mul(lever).toVar();
    local.addAssign(vec3(off.x.div(d).mul(press).mul(0.32), press.mul(local.y).mul(-0.7), off.z.div(d).mul(press).mul(0.32)));
    local.y.mulAssign(trodden(foot).mul(-0.84).add(1));
    return foot.add(local);
  })() as N;

  return {
    geometry, material, tries: Math.round(q.herbs * 100), range, shadow: rich, sink: 0.1,
    sow(x, z, r) {
      const h = ground.at(x, z), dense = meadow(x, z, h), slope = ground.slope(x, z);
      if (slope > 0.85) return 0;
      // En lisière, l'herbe se fait courte et rare : elle se fond dans le sable au lieu d'y dresser un mur.
      const lush = Math.min(1, Math.max(0, (dense - 0.03) / 0.55)), pick = r(), big = (0.62 + r() * 0.72) * (jungle(x, z, h) > 0.3 ? 1 : 0.22 + 0.78 * lush), of = (kind: number, size: number) => kind * KIND + size * big;
      // Les joncs ourlent les eaux calmes.
      if (h > 0.25 && h < 1.5 && beachMask(x, z) < 0.25) return pick < 0.4 ? of(HERB.jonc, 0.95) : 0;
      // Sous les arbres, quelques herbes rases en nappes, jamais une touffe seule sur la pierre.
      if (jungle(x, z, h) > 0.3) return slope > 0.42 ? 0 : fbm(x * 0.14, z * 0.14, 97, 2) > 0.12 ? (pick < 0.34 ? of(pick < 0.07 ? HERB.folle : HERB.gazon, 0.34) : 0) : pick < 0.03 ? of(HERB.large, 0.36) : 0;
      if (dense < 0.03 + r() ** 1.4 * 0.75) return 0;
      // À la limite du sable, un gazon plus bas, percé de quelques brins longs.
      if (lush < 0.5) return pick < 0.25 ? 0 : pick < 0.75 ? of(HERB.gazon, 0.36) : pick < 0.93 ? of(HERB.folle, 0.5) : of(HERB.jonc, 0.5);
      const bloom = fbm(x * 0.085, z * 0.085, 92, 2), gold = fbm(x * 0.055, z * 0.055, 91, 3);
      if (bloom > 0.27 && lush > 0.5 && pick < 0.03) return of(HERB.pourpre, 0.72);
      if (bloom < -0.18 && pick < 0.12) return of(HERB.jaune, 0.46);
      // Par grandes plaques : ici les herbes blondes montées en graine, là un gazon vert semé de joncs.
      if (gold > 0.03 + (r() - 0.5) * 0.12) return pick < 0.24 ? of(HERB.folle, 0.64) : pick < 0.36 ? of(HERB.epis, 0.7) : of(HERB.gazon, 0.58);
      return pick > 0.965 ? of(HERB.jonc, 0.68) : pick > 0.92 ? of(HERB.large, 0.34) : pick > 0.84 ? of(HERB.folle, 0.58) : of(HERB.gazon, 0.54);
    },
  };
}

/**
 * Style Dessin : de vrais brins, larges et effilés, au lieu de cartes. Une touffe en porte quelques-uns, écartés, pour couvrir le sol d'un tapis
 * régulier ; les fleurs, les épis et les larges feuilles restent des images (`herbCrop`).
 */
export function bladeCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const many = q.smallShadows ? 9 : 7, pos: number[] = [], root: number[] = [], index: number[] = [];
  for (let k = 0; k < many; k++) {
    const a = k * 2.39996, far = 0.32 * Math.sqrt(k / many), b = k * 7;
    for (const [s, y] of [[-1, 0], [1, 0], [-1, 0.36], [1, 0.36], [-0.8, 0.72], [0.8, 0.72], [0, 1]]) {
      pos.push(s, y, 0);
      root.push(Math.cos(a) * far, Math.sin(a) * far, a * 1.7, 1 - 0.42 * ((k * 0.618) % 1));
    }
    index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4, b + 4, b + 5, b + 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('root', new THREE.Float32BufferAttribute(root, 4));
  geometry.setIndex(index);

  const range = q.herbRange, material = manner(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), 'feuille');
  material.contextNode = leafShade(q);
  const { at: foot, size, turn, thin, away } = unpackSpot(range), blade: N = attribute('root', 'vec4'), y: N = (positionGeometry as N).y;
  const own: N = fract(foot.x.mul(5.31).add(foot.z.mul(3.17)).add(blade.z)).toVertexStage(), gust: N = smoothstep(0.35, 0.9, gustAt(foot)), metres: N = away.mul(range);
  const tone: N = (bladeTone(grassTone(tex, foot.xz), y, own, metres, gust.mul(0.7)) as N).toVertexStage();
  // Un versant plus clair que l'autre, de près.
  material.colorNode = tone.mul((positionGeometry as N).x.mul(smoothstep(14, 3, metres.toVertexStage())).mul(0.16).add(1));
  material.normalNode = toView(vec3(0, 1, 0));
  material.emissiveNode = through(tone, y.mul(0.5));
  const heightOf = (at: N): N => (texture(tex.height, at.div(WORLD_SIZE).add(0.5)) as N).level(0).r;
  material.positionNode = Fn(() => {
    const heading: N = turn.add(blade.z).toVar(), dir: N = vec2(cos(heading), sin(heading)).toVar(), out: N = spun(vec3(blade.x, 0, blade.y), turn).toVar();
    const base: N = foot.add(out).add(vec3(0, heightOf(foot.xz.add(out.xz)).sub(heightOf(foot.xz)), 0)).toVar();
    const tall: N = size.mul(blade.w).mul(1.18).mul(pluies.mul(0.12).sub(brumes.mul(0.18)).add(1)).toVar(), lever: N = y.mul(y).toVar();
    const wide: N = (positionGeometry as N).x.mul(own.mul(0.0095).add(0.0115)).mul(metres.mul(0.05).add(1)).mul(thin.mul(0.25).add(0.75)).mul(smoothstep(0.02, 0.16, tall));
    const lean: N = own.mul(7.3).fract().mul(0.55).add(0.22).mul(tall).mul(lever);
    const local: N = vec3(dir.x.mul(wide).sub(dir.y.mul(lean)), tall.mul(y).mul(lever.mul(-0.12).add(1)), dir.y.mul(wide).add(dir.x.mul(lean))).toVar();
    local.addAssign(windSway(lever, 0.2, turn, foot).mul(tall));
    const off: N = base.add(local).sub(walker), d: N = off.xz.length().max(0.05).toVar();
    const press: N = smoothstep(0.75, 0.12, d).mul(smoothstep(1.2, 0.4, foot.y.sub(walker.y).abs())).mul(lever).toVar();
    local.addAssign(vec3(off.x.div(d).mul(press).mul(0.32), press.mul(local.y).mul(-0.7), off.z.div(d).mul(press).mul(0.32)));
    local.y.mulAssign(trodden(foot).mul(-0.84).add(1));
    return base.add(local);
  })() as N;

  const { sow } = herbCrop(q, ground, tex);
  return {
    geometry, material, tries: Math.round(q.herbs * 100), range, shadow: false, sink: 0.04,
    sow(x, z, r) {
      const code = sow(x, z, r), kind = Math.floor(code / KIND);
      if (code && (kind === HERB.gazon || kind === HERB.folle || kind === HERB.jonc)) return code;
      if (code || ground.slope(x, z) > 0.5 || jungle(x, z, ground.at(x, z)) < 0.3) return 0;
      // Sous les arbres, un tapis ras et clair, en nappes : ailleurs, la terre se voit.
      return r() < (fbm(x * 0.14, z * 0.14, 97, 2) > -0.05 ? 0.5 : 0.16) ? HERB.gazon * KIND + 0.26 + r() * 0.2 : 0;
    },
  };
}

/** Feuilles tombées et brindilles, posées sur le sol qu'elles épousent. */
export function litterCrop(q: Quality, ground: Ground, tex: Textures): Crop {
  const rand = rng(404), pos: number[] = [], nor: number[] = [], heart: number[] = [], cell: number[] = [], index: number[] = [], many = q.smallShadows ? 14 : 10;
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996 + rand(), r = 0.08 + 0.5 * Math.sqrt(i / many), cx = Math.cos(a) * r, cz = Math.sin(a) * r, turn = rand() * 6.283, twig = i % 4 === 3;
    const half = twig ? 0.1 + rand() * 0.09 : 0.026 + rand() * 0.022, curl = twig ? 0 : 0.5 + rand() * 1.3, tilt = twig ? 0 : (rand() - 0.5) * 1.1, base = pos.length / 3, u = i % 2, v = twig || i % 4 === 2 ? 0 : 1;
    for (const s of [-1, 0, 1]) for (const t of [-1, 1]) {
      const x = s * half, z = t * half;
      pos.push(cx + x * Math.cos(turn) - z * Math.sin(turn), 0.01 + Math.abs(s) * curl * half * 0.55 + (1 + t * Math.sign(tilt)) * half * Math.abs(tilt) * 0.6, cz + x * Math.sin(turn) + z * Math.cos(turn));
      // Chaque feuille prend la lumière selon son pli et sa pente : sans cela, elles ont l'air collées au sol.
      const lx = -s * curl * 0.55, lz = -tilt * 0.6, l = Math.hypot(lx, 1, lz);
      nor.push((lx * Math.cos(turn) - lz * Math.sin(turn)) / l, 1 / l, (lx * Math.sin(turn) + lz * Math.cos(turn)) / l);
      heart.push(cx, cz);
      cell.push((u + 0.5 + s * 0.48) / 2, (v + 0.5 + t * 0.48) / 2);
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('heart', new THREE.Float32BufferAttribute(heart, 2));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(cell, 2));
  geometry.setIndex(index);

  const range = q.detailRange * 0.46, material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, alphaTest: 0.5 });
  const { at: foot, size, turn } = unpackSpot(range), shot: N = texture(tex.herbs, cellOf(float(HERB.debris), attribute('uv', 'vec2'))) as N;
  const own: N = fract(foot.x.mul(7.7).add(foot.z.mul(2.9)).add((attribute('heart', 'vec2') as N).x.mul(31))).toVertexStage();
  const brown: N = saturation(shot.rgb, float(0.42)).mul(mix(vec3(0.42, 0.35, 0.25), vec3(0.8, 0.7, 0.47), own));
  const leaf: N = tex.paint ? shot.rgb.mul(own.mul(0.35).add(0.75)) : brown, fallen: N = mix(leaf, brown.mul(mix(vec3(1.55, 0.88, 0.45), vec3(1.7, 1.25, 0.6), own)), rousse.mul(tex.paint ? 0 : 0.8)).toVar();
  material.colorNode = vec4(fallen, shot.a);
  // Comme le sol qu'elles couvrent : à l'ombre des arbres, elles restent brunes au lieu de faire des trous noirs.
  if (tex.paint) manner(material, 'peint');
  else material.emissiveNode = fallen.mul(filtered).mul(0.9);
  material.normalNode = toView((spun(attribute('normal', 'vec3'), turn) as N).toVertexStage().normalize());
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
      if (h < 1.6 || ground.slope(x, z) > 0.5 || r() > 0.12 + dense * 1.2 + Math.max(0, fbm(x * 0.1, z * 0.1, 95, 2)) * 1.4) return 0;
      return 0.75 + r() * 0.7;
    },
  };
}
