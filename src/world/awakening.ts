import * as THREE from 'three/webgpu';
import type { Quality } from '../core/quality';
import { PROPERTIES, type Matter } from '../craft/matter';
import { soil } from '../survival/garden';
import { FALLEN, STONES, hear, type Circle } from '../survival/stones';
import { ageHue, force, hue, seats } from './awake';
import { createBloom } from './bloom';
import { RUINS, VOLCANO } from './grande';
import type { Items } from './items';
import { heightAt } from './terrain';
import { SEATS, plume } from './traces';

/** Portée du geste vers une pierre, et distance d'où elle sent ce que l'on tient. */
const HAND = 2.3, SENSE = 6;
const TONE = new THREE.Color();

/** Met en scène l'éveil : ce que montrent les pierres, et ce que l'île devient. Règles dans `survival/stones.ts`. */
export class Awakening {
  readonly group = new THREE.Group();
  private readonly bloom: THREE.Mesh;
  private readonly smoke: THREE.Mesh;
  private age = -1;
  /** Vrai dès la première image : ce qui était caché se montre d'abord à la compilation. */
  private settled = false;

  constructor(readonly circle: Circle, private readonly items: Items, q: Quality) {
    this.bloom = createBloom(q);
    this.smoke = plume(items.tex, new THREE.Vector3(VOLCANO.x, heightAt(VOLCANO.x, VOLCANO.z), VOLCANO.z), 60, force.inflammabilite);
    this.group.add(this.bloom, this.smoke);
    // Au fil des âges, une part de ce qui repousse n'est plus tout à fait la même chose.
    items.wild = (base, i) => (circle.age && i % 3 === circle.age % 3 ? circle.strain(base) : base);
  }

  /** Pierre à portée de main, devant soi ; -1 s'il n'y en a pas. */
  facing(eye: THREE.Vector3, forward: THREE.Vector3): number {
    const flat = Math.hypot(forward.x, forward.z) || 1;
    let best = -1, least = HAND;
    SEATS.forEach(({ x, z }, i) => {
      const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
      if (i === FALLEN || d > least || (dx * forward.x + dz * forward.z) / (d * flat) < 0.6) return;
      [best, least] = [i, d];
    });
    return best;
  }

  update(dt: number, days: number, eye: THREE.Vector3, held: Matter | null): void {
    const { circle } = this, first = !this.settled, ease = first ? 1 : 1 - Math.exp(-dt * 0.45);
    this.settled = true;
    if (circle.age !== this.age) {
      this.items.turnOver(eye, first ? 0 : 25);
      this.age = circle.age;
    }
    for (const k of PROPERTIES) force[k].value += (circle.force(k) - force[k].value) * ease;
    TONE.copy(ageHue(circle.age));
    hue.value.lerp(TONE_AT.set(TONE.r, TONE.g, TONE.b), ease);
    soil.rich = circle.force('vivant');
    soil.bold = circle.force('instabilite');
    this.items.haste = 1 + 1.5 * soil.rich;
    this.bloom.visible = force.vivant.value > 0.01;
    this.smoke.visible = force.inflammabilite.value > 0.02;

    if (Math.hypot(eye.x - RUINS.x, eye.z - RUINS.z) > 120) return;
    const calls = circle.calls(days), quick = first ? 1 : 1 - Math.exp(-dt * 3);
    let best = 0;
    for (let i = 0; i < STONES; i++) {
      const c = calls.find((x) => x.stone === i), { x, z } = SEATS[i];
      const near = Math.max(0, 1 - Math.max(0, Math.hypot(x - eye.x, z - eye.z) - 2) / SENSE);
      // Elle réchauffe sa lueur à mesure que l'objet tenu lui convient.
      const accord = c && !c.lit && held ? hear(held, c, circle.age).accord ** 2 * near : 0;
      best = Math.max(best, accord);
      const s = seats[i];
      s.x += ((c ? 1 : 0.1) - s.x) * quick;
      s.y += (accord - s.y) * quick;
      s.z += ((c?.lit ? 1 : 0) - s.z) * quick;
    }
    const slab = seats[STONES];
    slab.x += ((calls.length ? 0.35 + 0.35 * calls.filter((c) => c.lit).length : 0.1) - slab.x) * quick;
    slab.y += (best * 0.6 - slab.y) * quick;
  }

  /** Le milieu de la gravure d'une pierre, d'où part sa lueur. */
  heart(stone: number): THREE.Vector3 {
    const { x, z } = SEATS[stone], k = 0.88;
    const px = RUINS.x + (x - RUINS.x) * k, pz = RUINS.z + (z - RUINS.z) * k;
    return new THREE.Vector3(px, heightAt(px, pz) + 1.2, pz);
  }
}
const TONE_AT = new THREE.Vector3();
