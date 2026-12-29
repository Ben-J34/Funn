/**
 * La marche des habitants, sans Three.js. Les pieds commandent, les jambes suivent :
 * un pied posé ne glisse pas, et chacun trouve la hauteur du sol sous lui.
 *
 * Repère : z vers l'avant, y vers le haut. Une rotation positive autour de x envoie la jambe vers l'arrière,
 * comme `bone.rotation.x` dans le jeu.
 */
export interface Limbs {
  /** Hanche, genou, cheville au repos, vus de profil : [y, z], la hauteur comptée depuis le sol. */
  hip: [number, number];
  knee: [number, number];
  ankle: [number, number];
  /** Plante du pied, articulation des orteils, au repos : [y, z]. */
  ball: [number, number];
}
export interface Leg { thigh: number; shin: number; foot: number; toes: number; /** Ce pied porte-t-il le corps ? */ down: boolean }
export interface Pose { /** Affaissement du bassin, en mètres. */ sink: number; left: Leg; right: Leg; /** Pas en cours, de -1 (pied droit devant) à 1 (pied gauche devant). */ swing: number }

/** Part du cycle où le pied touche le sol. Au-dessus de la moitié : on marche, on ne court pas. */
const DOWN = 0.62;
/** Le pied va plus loin derrière le corps que devant : c'est lui qui pousse. */
const AHEAD = 0.44;
/** Bascule du pied en poussant, puis en se posant ; et recul du talon derrière la cheville. */
const PUSH = 0.6, STRIKE = 0.22, HEEL = 0.04;
const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (t: number, a: number, b: number) => smooth(Math.min(1, Math.max(0, (t - a) / (b - a))));

export class Stride {
  /** Avancée dans le cycle : un tour pour deux pas. */
  phase = 0;
  /** 0 à l'arrêt, 1 en marche. */
  amount = 0;

  /** `length` : distance parcourue en un cycle, soit deux pas. */
  constructor(private readonly limbs: Limbs, readonly length: number) {}

  /** `gone` : mètres parcourus depuis la dernière image, demi-tours compris. */
  advance(dt: number, gone: number): void {
    const walking = dt > 0 && gone / dt > 0.12;
    this.amount += ((walking ? 1 : 0) - this.amount) * (1 - Math.exp(-dt * (walking ? 6 : 4.5)));
    if (this.amount < 0.004 && !walking) this.amount = 0;
    this.phase = (this.phase + gone / this.reach) % 1;
  }

  /** Longueur du cycle en cours : les premiers pas sont plus courts. */
  private get reach(): number {
    return this.length * Math.max(0.3, this.amount);
  }

  /** Ce que la cheville gagne quand le pied bascule : autour de la plante si le talon se lève, autour du talon si la pointe se lève. */
  private roll(pitch: number): [y: number, z: number] {
    const { ankle, ball } = this.limbs, c = Math.cos(pitch), s = Math.sin(pitch);
    const [y, z] = pitch > 0 ? [ankle[0] - ball[0], ankle[1] - ball[1]] : [ankle[0], HEEL];
    return [y * c - z * s - y, y * s + z * c - z];
  }

  /** Où est la cheville, et comment le pied est penché (positif : talon levé). */
  private step(phase: number): { z: number; y: number; pitch: number; down: boolean } {
    const p = ((phase % 1) + 1) % 1, k = this.amount, travel = this.reach * DOWN * Math.min(1, k / 0.3), down = p < DOWN;
    const t = down ? p / DOWN : (p - DOWN) / (1 - DOWN);
    const pitch = (down ? ramp(t, 0.45, 1) * PUSH - (1 - ramp(t, 0, 0.16)) * STRIKE : PUSH * (1 - ramp(t, 0, 0.6)) - STRIKE * ramp(t, 0.55, 1)) * k;
    const [y, z] = this.roll(pitch);
    return { z: travel * (down ? AHEAD - t : AHEAD - 1 + smooth(t)) + z, y: y + (down ? 0 : Math.sin(Math.PI * t) * 0.045 * k), pitch, down };
  }

  /** `ground(z)` : hauteur du sol sous un pied situé à `z` mètres devant le corps, relative au corps ; à gauche puis à droite. `crouch` : genoux pliés, en mètres ; `back` : bassin reculé d'autant, pour garder l'équilibre. */
  pose(ground: (left: boolean, z: number) => number = () => 0, crouch = 0, back = 0): Pose {
    const { hip: rest, knee: bent, ankle } = this.limbs, hip = [rest[0], rest[1] - back], knee = [bent[0], bent[1] - back];
    const L1 = Math.hypot(knee[0] - hip[0], knee[1] - hip[1]), L2 = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]);
    const a1 = Math.atan2(knee[1] - hip[1], hip[0] - knee[0]), a2 = Math.atan2(ankle[1] - knee[1], knee[0] - ankle[0]);
    const feet = [true, false].map((left) => {
      const s = this.step(this.phase + (left ? 0 : 0.5)), z = ankle[1] + s.z;
      return { ...s, z, y: ankle[0] + s.y + ground(left, z) };
    });
    // Le bassin descend juste assez pour que les deux pieds atteignent leur place, sans jamais tendre la jambe à fond.
    const full = (L1 + L2) * 0.992;
    let sink = Math.max(crouch, 0.014 * this.amount);
    for (const f of feet) sink = Math.max(sink, hip[0] - f.y - Math.sqrt(Math.max(0.01, full ** 2 - (f.z - hip[1]) ** 2)));
    const top = hip[0] - sink;
    const [left, right] = feet.map((f): Leg => {
      const dz = f.z - hip[1], dy = top - f.y, d = Math.min(full, Math.hypot(dz, dy)), aim = Math.atan2(dz, dy);
      const open = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
      const t1 = aim + open, t2 = Math.atan2(f.z - (hip[1] + L1 * Math.sin(t1)), top - L1 * Math.cos(t1) - f.y);
      const thigh = a1 - t1, shin = a2 - t2 - thigh;
      return { thigh, shin, foot: f.pitch - thigh - shin, toes: -Math.max(0, f.pitch) * 0.85, down: f.down };
    });
    return { sink, left, right, swing: Math.cos(this.phase * 2 * Math.PI) * this.amount };
  }
}
