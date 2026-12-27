/** Démarche : rythme des pas, balancement de la tête, encaissement des sauts. Sans Three.js. */
const STRIDE = { marche: 0.78, course: 1.25 };

export class Gait {
  /** Avancée dans le cycle : un pas tous les π, pied gauche puis pied droit. */
  phase = 0;
  /** Ampleur de la marche, 0 à l'arrêt, 1 en marchant, davantage en courant. */
  amount = 0;
  /** Affaissement des genoux après une chute, en mètres. */
  dip = 0;
  private dipSpeed = 0;
  private x = 0;
  private z = 0;
  private fall = 0;

  /**
   * Avance jusqu'en (x, z). Renvoie vrai quand un pied se pose.
   * `walking` : les pieds touchent un sol ; `vy` : vitesse verticale.
   */
  update(dt: number, x: number, z: number, vy: number, walking: boolean, running: boolean): boolean {
    const gone = Math.hypot(x - this.x, z - this.z);
    this.x = x;
    this.z = z;
    // Déplacé d'un bond (embarquement, réveil) : ce n'est pas un pas.
    const moved = walking && gone < 1 ? gone : 0, speed = dt > 0 ? moved / dt : 0;
    const target = speed < 0.15 ? 0 : running ? 1.6 : Math.min(1, speed / 1.5);
    this.amount += (target - this.amount) * (1 - Math.exp(-dt * 7));

    if (!walking) this.fall = Math.min(this.fall, vy);
    else {
      if (this.fall < -1.5) this.dipSpeed += this.fall * 0.22;
      this.fall = 0;
    }
    // Ressort amorti : on fléchit, on se redresse.
    this.dipSpeed += (-this.dip * 90 - this.dipSpeed * 13) * dt;
    this.dip = Math.max(-0.28, this.dip + this.dipSpeed * dt);

    const before = Math.floor(this.phase / Math.PI);
    this.phase += (moved / (running ? STRIDE.course : STRIDE.marche)) * Math.PI;
    return Math.floor(this.phase / Math.PI) !== before;
  }

  /** Hauteur de l'œil : au plus bas quand le pied se pose. */
  get bob(): number {
    return (Math.abs(Math.sin(this.phase)) - 0.6) * 0.026 * this.amount + this.dip;
  }

  /** Balancement latéral, d'un pied sur l'autre, entre -1 et 1. */
  get sway(): number {
    return Math.sin(this.phase) * Math.min(1, this.amount);
  }
}
