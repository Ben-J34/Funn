import * as THREE from 'three/webgpu';
import { BRDF_Lambert, bitangentView, diffuseColor, normalView, normalViewGeometry, positionViewDirection, property, roughness, smoothstep, vec3 } from 'three/tsl';
import type { N } from './tsl';

/**
 * Lumière sur la chair et sur les cheveux. Le modèle courant de Three n'éclaire que des surfaces dures :
 * la peau laisse filer du rouge au bord de l'ombre, un cheveu renvoie un trait de lumière en travers de la mèche.
 */
interface Direct { lightDirection: N; lightColor: N; reflectedLight: { directDiffuse: N; directSpecular: N } }
const Physical = THREE.PhysicalLightingModel as unknown as new () => { direct(input: Direct, builder: unknown): void };

/** Jusqu'où chaque couleur tourne au-delà du bord de l'ombre : le rouge voyage loin dans la chair, le bleu presque pas. */
const WRAP = [0.34, 0.12, 0.06] as const;

class SkinLight extends Physical {
  constructor(private readonly glow: number) { super(); }

  override direct(input: Direct, builder: unknown): void {
    super.direct(input, builder);
    // Le rouge suit la forme du corps, pas le grain : c'est lui qui adoucit la peau.
    const { lightDirection, lightColor, reflectedLight } = input, facing: N = (normalViewGeometry as N).dot(lightDirection).toVar(), w: N = vec3(...WRAP);
    const spread: N = facing.add(w).div(w.add(1)).max(0).pow(1.35).sub(facing.max(0)).max(0);
    reflectedLight.directDiffuse.addAssign(spread.mul(lightColor).mul(this.glow).mul((BRDF_Lambert as unknown as (i: object) => N)({ diffuseColor: (diffuseColor as N).rgb })));
  }
}

/** Hasard du brin, écrit par la matière, lu par la lumière. */
export const strandShift = property('float', 'strandShift') as unknown as N;

class HairLight extends Physical {
  override direct({ lightDirection, lightColor, reflectedLight }: Direct): void {
    const n: N = normalView, v: N = positionViewDirection, along: N = (bitangentView as N).add(n.mul(strandShift)).normalize().toVar();
    const half: N = (lightDirection as N).add(v).normalize(), tl: N = along.dot(lightDirection), facing: N = n.dot(lightDirection).toVar();
    // Un cylindre éclairé de côté : doux, jamais plat.
    const round: N = tl.mul(tl).oneMinus().max(0).sqrt().mul(facing.add(0.45).div(1.45).max(0)).mul(0.92);
    reflectedLight.directDiffuse.addAssign(round.mul(lightColor).mul((BRDF_Lambert as unknown as (i: object) => N)({ diffuseColor: (diffuseColor as N).rgb })));
    // Deux reflets : l'un blanc, à la surface ; l'autre teinté, plus large, qui a traversé le cheveu.
    const gloss = (shift: number, sharp: number): N => {
      const th: N = along.add(n.mul(shift)).normalize().dot(half);
      return smoothstep(-1, 0, th).mul(th.mul(th).oneMinus().max(0).sqrt().pow(sharp));
    };
    const lit: N = smoothstep(-0.25, 0.35, facing).mul((roughness as N).oneMinus());
    const shine: N = vec3(gloss(-0.09, 95)).mul(0.05).add((diffuseColor as N).rgb.mul(gloss(0.14, 22)).mul(0.95));
    reflectedLight.directSpecular.addAssign(shine.mul(lit).mul(lightColor));
  }
}

export class SkinMaterial extends THREE.MeshStandardNodeMaterial {
  /** Part du rouge qui file dans l'ombre. */
  glow = 1;

  override setupLightingModel(): THREE.PhysicalLightingModel {
    return new SkinLight(this.glow) as unknown as THREE.PhysicalLightingModel;
  }
}

export class HairMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel(): THREE.PhysicalLightingModel {
    return new HairLight() as unknown as THREE.PhysicalLightingModel;
  }
}
