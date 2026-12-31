/**
 * La marche des habitants, sans Three.js. Les pieds commandent, les jambes suivent.
 * Un pied posé reste cloué là où il est, même si le corps tourne ; l'autre part du sol et va se poser où le corps sera.
 * À l'arrêt, on finit son pas, puis on ramène l'autre pied ; pour pivoter, on piétine.
 *
 * Repère du corps : x vers sa gauche, y vers le haut, z vers l'avant. Une rotation positive autour de x envoie la jambe
 * vers l'arrière, comme `bone.rotation.x` dans le jeu.
 */
export interface Limbs {
  /** Hanche, genou, cheville au repos, vus de profil : [y, z], la hauteur comptée depuis le sol. */
  hip: [number, number];
  knee: [number, number];
  ankle: [number, number];
  /** Plante du pied, articulation des orteils, au repos : [y, z]. */
  ball: [number, number];
  /** Écart du pied au milieu du corps. */
  width: number;
}
export interface Leg { thigh: number; shin: number; foot: number; toes: number; /** La jambe s'écarte, et le pied tourne par rapport au corps. */ spread: number; turn: number; /** Ce pied porte-t-il le corps ? */ down: boolean }
export interface Pose { /** Affaissement du bassin, et son glissement vers la jambe qui porte, en mètres. */ sink: number; shift: number; left: Leg; right: Leg; /** Pas en cours, de -1 (pied droit devant) à 1 (pied gauche devant). */ swing: number }
/** Où est le corps. */
export interface Spot { x: number; z: number; yaw: number }
interface Foot extends Spot { /** Parti d'où ; avancée du pas, de 0 à 1 ; nul s'il est posé. */ from: Spot; t: number | null; /** Hauteur et bascule de ce pas : entières en marche, moindres pour un piétinement. */ zeal: number; /** Un pas sur place. */ small: boolean }

/** Part du cycle où le pied touche le sol. Au-dessus de la moitié : on marche, on ne court pas. */
const DOWN = 0.61;
/** Le pied va plus loin derrière le corps que devant : c'est lui qui pousse. */
const AHEAD = 0.43;
/** Bascule du pied en poussant, puis en se posant ; et recul du talon derrière la cheville. */
const PUSH = 0.92, STRIKE = 0.27, HEEL = 0.04;
/** Hauteur gagnée par le pied qui avance, et durée d'un petit pas sur place. */
const LIFT = 0.035, SHUFFLE = 0.42;
/** Allure en dessous de laquelle on ne marche plus, on se place. */
const IDLE = 0.14;
const { sin, cos, min, max, hypot, atan2, abs, sqrt, PI } = Math;
const clamp = (t: number, a = 0, b = 1) => min(b, max(a, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Départ et arrivée sans à-coup, même pour l'accélération. */
const glide = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const ramp = (t: number, a: number, b: number) => smooth(clamp((t - a) / (b - a)));
const wrap = (a: number) => atan2(sin(a), cos(a));
const toward = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Une jambe presque tendue ne se bloque pas d'un coup : le genou garde toujours un peu de jeu. */
const supple = (d: number, full: number) => { const from = full * 0.98, room = full - from; return d < from ? d : from + room * (1 - Math.exp((from - d) / room)); };

export class Stride {
  /** Avancée dans le cycle : un tour pour deux pas ; le pied gauche se pose à 0. */
  phase = 0;
  /** 0 à l'arrêt, 1 en marche ; suit l'allure sans à-coup. */
  amount = 0;
  /** Allure lissée, en mètres par seconde, et ce qu'elle gagne ou perd par seconde. */
  speed = 0;
  surge = 0;
  private readonly body: Spot = { x: 0, z: 0, yaw: 0 };
  readonly feet: [Foot, Foot] = [this.foot(), this.foot()];
  private walking = false;
  private pacing = false;
  private sink = 0;
  private shift = 0;
  private placed = false;

  /** `length` : distance parcourue en un cycle, soit deux pas, à bonne allure. */
  constructor(private readonly limbs: Limbs, readonly length: number) {}

  /** À sa façon : pieds plus ou moins écartés, pointes vers le dehors, rebond. */
  wide = 1;
  toes = 0;
  bob = 1;
  /** Jambe qui porte à l'arrêt, de -1 (la droite) à 1 (la gauche) : l'autre pied s'avance un peu et s'ouvre. */
  ease = 0;

  private foot(): Foot {
    return { x: 0, z: 0, yaw: 0, from: { x: 0, z: 0, yaw: 0 }, t: null, zeal: 0, small: false };
  }
  /** Place d'un pied sous le corps, `ahead` mètres devant lui. */
  private under(i: number, { x, z, yaw }: Spot, ahead: number, narrow: number): Spot {
    const side = (i ? -1 : 1) * this.limbs.width * narrow, s = sin(yaw), c = cos(yaw);
    return { x: x + s * ahead + c * side, z: z + c * ahead - s * side, yaw };
  }
  /** Où se tient ce pied, à l'arrêt. */
  private rest(i: number, at: Spot): Spot {
    const out = i ? -1 : 1, free = clamp(-this.ease * out), yaw = at.yaw + out * (this.toes + free * 0.24), p = this.under(i, at, free * 0.07, this.wide * (1 + free * 0.22));
    return { x: p.x, z: p.z, yaw };
  }
  /** Debout, les deux pieds sous soi. */
  stand(at: Spot): void {
    Object.assign(this.body, { x: at.x, z: at.z, yaw: at.yaw });
    this.feet.forEach((f, i) => Object.assign(f, this.rest(i, at), { t: null }));
    this.amount = this.speed = this.surge = this.sink = this.shift = 0;
    this.walking = false;
    this.placed = true;
  }

  /** Longueur du cycle : qui va plus lentement fait des pas plus courts, et pas seulement moins nombreux. */
  private get reach(): number {
    return this.length * clamp(sqrt(this.speed / 1.05), 0.44, 1.2);
  }

  update(dt: number, at: Spot): void {
    const gone = hypot(at.x - this.body.x, at.z - this.body.z);
    if (!this.placed || gone > 1) return this.stand(at);
    if (dt <= 0) return;
    const was = this.speed, pace = gone / dt, turned = wrap(at.yaw - this.body.yaw) / dt;
    this.speed = toward(this.speed, pace, 9, dt);
    this.surge = toward(this.surge, (this.speed - was) / dt, 5, dt);
    Object.assign(this.body, { x: at.x, z: at.z, yaw: at.yaw });
    const go = pace > (this.walking ? IDLE * 0.7 : IDLE);
    if (go && !this.walking) {
      // On part du pied resté en arrière.
      const s = sin(at.yaw), c = cos(at.yaw), [l, r] = this.feet.map((f) => f.x * s + f.z * c), up = this.feet.findIndex((f) => f.t !== null), first = up >= 0 ? up : l <= r ? 0 : 1;
      this.phase = (up >= 0 ? DOWN + (1 - DOWN) * this.feet[up].t! : DOWN - 0.001) + (first ? 0.5 : 0);
    }
    this.walking = go;
    this.amount = toward(this.amount, go ? clamp(this.speed / 0.75, 0.35, 1) : 0, go ? 5 : 4, dt);
    if (this.amount < 0.004 && !go) this.amount = 0;
    const swap = go !== this.pacing;
    this.pacing = go;
    if (go) this.pace(gone, turned, swap);
    else this.settle(dt, at, swap);
  }

  /** En marche : l'horloge du pas dit quel pied est en l'air, et où il en est. */
  private pace(gone: number, turned: number, swap: boolean): void {
    const { reach, body } = this;
    this.phase = (this.phase + gone / reach) % 1;
    this.feet.forEach((f, i) => {
      const p = (this.phase + (i ? 0.5 : 0)) % 1;
      if (p < DOWN) {
        if (f.t !== null) this.land(f, this.under(i, body, AHEAD * reach * DOWN - p * reach, 0.72 * this.wide));
        return;
      }
      const t = (p - DOWN) / (1 - DOWN);
      if (f.t === null) Object.assign(f, { from: { x: f.x, z: f.z, yaw: f.yaw }, small: false });
      f.t = t;
      f.zeal = max(f.zeal * 0.9, this.amount);
      // Le corps aura encore avancé, et tourné, quand le pied touchera.
      const left = (1 - t) * (1 - DOWN) * reach, yaw = body.yaw + clamp(turned * (left / max(0.3, this.speed)) * 0.7, -0.5, 0.5);
      const to = this.under(i, { x: body.x + sin(yaw) * left, z: body.z + cos(yaw) * left, yaw }, AHEAD * reach * DOWN, 0.72 * this.wide);
      to.yaw += (i ? -1 : 1) * this.toes * 0.6;
      if (swap) this.resume(f, to, smooth(t));
      this.carry(f, to, smooth(t));
    });
  }
  private carry(f: Foot, to: Spot, k: number): void {
    f.x = f.from.x + (to.x - f.from.x) * k;
    f.z = f.from.z + (to.z - f.from.z) * k;
    f.yaw = f.from.yaw + wrap(to.yaw - f.from.yaw) * k;
  }
  /** On change d'avis en plein pas : le pied repart d'où il est, sans sauter, vers sa nouvelle place. */
  private resume(f: Foot, to: Spot, k: number): void {
    const left = max(0.04, 1 - k);
    f.from = { x: to.x + (f.x - to.x) / left, z: to.z + (f.z - to.z) / left, yaw: to.yaw + wrap(f.yaw - to.yaw) / left };
  }
  /** Le pied se pose, à la place promise : presque celle où il est déjà. */
  private land(f: Foot, to: Spot): void {
    if (hypot(f.x - to.x, f.z - to.z) < 0.03) Object.assign(f, { x: to.x, z: to.z });
    f.t = null;
  }

  /** À l'arrêt : finir le pas commencé, ramener l'autre pied, et rien de plus tant qu'on est d'aplomb. */
  private settle(dt: number, at: Spot, swap: boolean): void {
    const homes = this.feet.map((_, i) => this.rest(i, at)), off = this.feet.map((f, i) => hypot(f.x - homes[i].x, f.z - homes[i].z) + abs(wrap(f.yaw - homes[i].yaw)) * 0.16);
    const up = this.feet.findIndex((f) => f.t !== null);
    this.feet.forEach((f, i) => {
      if (f.t !== null) {
        if (swap) this.resume(f, homes[i], glide(f.t));
        f.t = min(1, f.t + dt / SHUFFLE);
        // De là où il est vers sa place : la fin du trajet, étirée sur ce qui reste.
        const k = glide(f.t);
        this.carry(f, homes[i], k);
        if (f.t >= 1) f.t = null;
      } else if (up < 0 && off[i] > (off[1 - i] > off[i] ? 9 : 0.085)) {
        f.from = { x: f.x, z: f.z, yaw: f.yaw };
        f.t = 0;
        f.small = true;
        f.zeal = clamp(off[i] * 2.2, 0.25, 0.7);
      }
    });
  }

  /** Ce que la cheville gagne quand le pied bascule : autour de la plante si le talon se lève, autour du talon si la pointe se lève. */
  private roll(pitch: number): [y: number, z: number] {
    const { ankle, ball } = this.limbs, c = cos(pitch), s = sin(pitch);
    const [y, z] = pitch > 0 ? [ankle[0] - ball[0], ankle[1] - ball[1]] : [ankle[0], HEEL];
    return [y * c - z * s - y, y * s + z * c - z];
  }

  /** Comment le pied est penché : positif, talon levé. */
  private pitch(i: number): number {
    const f = this.feet[i];
    if (f.t !== null) return (PUSH * (1 - ramp(f.t, -0.12, 0.72)) / (1 - ramp(0, -0.12, 0.72)) - STRIKE * ramp(f.t, 0.45, 1)) * f.zeal * (f.small ? 0.6 * ramp(f.t, 0, 0.3) : 1);
    if (!this.walking) return 0;
    const t = ((this.phase + (i ? 0.5 : 0)) % 1) / DOWN;
    // Il déroule du talon à la plante, puis pousse. Le premier pas n'a pas de talon à poser.
    return (clamp((t - 0.5) / 0.5) ** 2 * PUSH - (1 - ramp(t, 0, 0.24)) * STRIKE) * min(this.amount, t > 0.5 ? 1 : f.zeal);
  }
  private readonly tilt: [number, number] = [0, 0];

  /**
   * `floor(x, z)` : hauteur du sol sous un pied, comptée depuis `y`, celle du corps.
   * `crouch` : genoux pliés, en mètres ; `back` : bassin reculé d'autant, pour garder l'équilibre.
   * `aside` : bassin porté vers sa gauche, en mètres ; `tilt` : hanche gauche plus haute que la droite, en radians.
   */
  pose(dt: number, floor: (x: number, z: number) => number = () => 0, crouch = 0, back = 0, aside = 0, tilt = 0): Pose {
    const { hip: rest, knee: bent, ankle, width } = this.limbs, hip = [rest[0], rest[1] - back], knee = [bent[0], bent[1] - back], { body, amount: k } = this;
    const L1 = hypot(knee[0] - hip[0], knee[1] - hip[1]), L2 = hypot(ankle[0] - bent[0], ankle[1] - bent[1]);
    const a1 = atan2(knee[1] - hip[1], hip[0] - knee[0]), a2 = atan2(ankle[1] - bent[1], bent[0] - ankle[0]);
    const s = sin(body.yaw), c = cos(body.yaw), feet = this.feet.map((f, i) => {
      // La bascule suit sa consigne de près : aucun changement d'allure ne la fait sauter.
      const pitch = (this.tilt[i] = dt > 0 ? toward(this.tilt[i], this.pitch(i), 30, dt) : this.pitch(i));
      const dx = f.x - body.x, dz = f.z - body.z, [up, on] = this.roll(pitch), hop = f.t === null ? 0 : sin(PI * smooth(f.t)) * LIFT * f.zeal;
      return { pitch, down: f.t === null, x: dx * c - dz * s, z: dx * s + dz * c + on + ankle[1], y: ankle[0] + up + hop + clamp(floor(f.x, f.z), -0.3, 0.3), yaw: clamp(wrap(f.yaw - body.yaw), -0.7, 0.7) };
    });
    // Le bassin ondule : haut quand une seule jambe porte, bas quand les deux se partagent le poids.
    const full = (L1 + L2) * 0.9985, wave = this.walking ? 0.5 + 0.5 * cos(this.phase * 4 * PI + 0.4) : 0.3, stretch = AHEAD * DOWN * this.reach;
    let need = max(crouch, k * (0.005 + (full - sqrt(full ** 2 - stretch ** 2)) * wave * 0.45 * this.bob));
    // Un creux, une marche, un arrêt pieds écartés : on descend autant qu'il faut.
    const rise = feet.map((_, i) => (i ? -1 : 1) * width * sin(tilt));
    for (const [i, f] of feet.entries()) if (f.down) need = max(need, hip[0] + rise[i] - f.y - sqrt(max(0.01, (full * 1.012) ** 2 - (f.z - hip[1]) ** 2)));
    this.sink = dt > 0 ? toward(this.sink, need, 16, dt) : need;
    const load = feet.map((f) => (f.down ? 1 : 0)), lean = (feet[0].x * load[0] + feet[1].x * load[1]) / max(1, load[0] + load[1]);
    this.shift = dt > 0 ? toward(this.shift, clamp(lean * 0.3, -0.026, 0.026) + aside, 7, dt) : 0;
    const [left, right] = feet.map((f, i): Leg => {
      const dz = f.z - hip[1], dy = hip[0] - this.sink + rise[i] - f.y, d = supple(hypot(dz, dy), full), aim = atan2(dz, dy);
      const open = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const t1 = aim + open, t2 = atan2(aim === 0 && !open ? 0 : d * sin(aim) - L1 * sin(t1), d * cos(aim) - L1 * cos(t1));
      const thigh = a1 - t1, shin = a2 - t2 - thigh;
      return { thigh, shin, foot: f.pitch - thigh - shin, toes: -max(0, f.pitch) * 0.85, spread: Math.asin(clamp((f.x - this.shift - (i ? -width : width)) / d, -0.4, 0.4)), turn: f.yaw, down: f.down };
    });
    return { sink: this.sink, shift: this.shift, left, right, swing: cos(this.phase * 2 * PI - 0.12) * k };
  }
}
