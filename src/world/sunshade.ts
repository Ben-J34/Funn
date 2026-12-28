import * as THREE from 'three/webgpu';

/** Ce que l'ombre couvre : un carré de ce demi-côté, poussé un peu devant le joueur. Derrière lui, elle ne servirait à rien. */
export const SHADE = { half: 26, ahead: 10 };
/** Distance de l'astre au sol qu'il éclaire : de quoi garder dans le cadre une falaise à contre-jour. */
const AWAY = 110;

const UP = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), rise = new THREE.Vector3(), at = new THREE.Vector3(), home = new THREE.Vector3();
/** Écart entre deux repères. */
const HOME = 32;

/** Règle une fois pour toutes la carte d'ombre du soleil. */
export function frameSun(sun: THREE.DirectionalLight, size: number): void {
  const { shadow } = sun, { half } = SHADE, texel = (half * 2) / size;
  shadow.mapSize.setScalar(size);
  Object.assign(shadow.camera, { left: -half, right: half, bottom: -half, top: half, near: 1, far: AWAY * 2 });
  shadow.camera.updateProjectionMatrix();
  // Le long de la surface : à peine plus que la largeur du flou, sinon une face rasante se fait de l'ombre à elle-même.
  shadow.normalBias = texel * 1.3 + 0.003;
  // Vers la lumière : deux centimètres, trop peu pour décoller une ombre de son objet.
  shadow.bias = -0.02 / (AWAY * 2);
}

/**
 * Amène le soleil au-dessus du joueur. L'ombre glisse par cases entières de sa carte : chaque point du monde y garde sa place
 * exacte, et les bords ne scintillent pas quand on marche ou qu'on tourne la tête.
 * `dir` : vers l'astre ; `look` : regard ; `eye` : œil, en mètres.
 */
export function followSun(sun: THREE.DirectionalLight, dir: THREE.Vector3, eye: THREE.Vector3, look: THREE.Vector3): void {
  const flat = Math.hypot(look.x, look.z) || 1, texel = (SHADE.half * 2) / sun.shadow.mapSize.x;
  at.set(eye.x + (look.x / flat) * SHADE.ahead, eye.y - 1.5, eye.z + (look.z / flat) * SHADE.ahead);
  // Les axes de la caméra d'ombre, tels que `lookAt` les donne.
  side.crossVectors(UP, dir).normalize();
  rise.crossVectors(dir, side).normalize();
  // On compte les cases depuis un repère tout proche : depuis le centre de l'île, la course du soleil les ferait défiler.
  home.set(Math.round(eye.x / HOME) * HOME, 0, Math.round(eye.z / HOME) * HOME);
  for (const axis of [side, rise]) {
    const d = at.dot(axis) - home.dot(axis);
    at.addScaledVector(axis, Math.round(d / texel) * texel - d);
  }
  sun.target.position.copy(at);
  sun.position.copy(at).addScaledVector(dir, AWAY);
}

/** Marge autour de ce qui porte une ombre, en mètres : la carte a une image de retard quand on tourne la tête. */
const LAG = 2;
/** Au-delà, l'ombre d'une chose sort du cadre ou s'est perdue. */
const FALL = 80;

/** Dit ce qui mérite d'être dessiné dans la carte d'ombre : ce qui est dans son cadre, et dont l'ombre tombe dans le champ. */
export class Casting {
  private readonly dir = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly rise = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly off = new THREE.Vector3();

  /** À appeler après `followSun`, avec le même astre. */
  update(sun: THREE.DirectionalLight, dir: THREE.Vector3, camera: THREE.Camera): void {
    this.dir.copy(dir);
    this.at.copy(sun.target.position);
    this.side.crossVectors(UP, dir).normalize();
    this.rise.crossVectors(dir, this.side).normalize();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  }

  /** Une boule qui contient la chose : on la fait glisser le long de la lumière jusqu'à la mer. */
  reaches(x: number, y: number, z: number, radius: number): boolean {
    const { off, ball, dir } = this;
    off.set(x, y, z).sub(this.at);
    if (Math.max(Math.abs(off.dot(this.side)), Math.abs(off.dot(this.rise))) > SHADE.half + radius) return false;
    ball.radius = radius + LAG;
    const far = Math.min(FALL, (y + ball.radius + 2) / Math.max(0.02, dir.y));
    for (let s = 0; s < far + ball.radius; s += ball.radius * 0.8) {
      ball.center.set(x, y, z).addScaledVector(dir, -s);
      if (this.frustum.intersectsSphere(ball)) return true;
    }
    return false;
  }
}
