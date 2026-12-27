import * as THREE from 'three/webgpu';
import { assemble, canAssemble, type Assembly, type Effect } from './craft/assemble';
import { Bag } from './craft/bag';
import { BASES, type BaseId, type Matter } from './craft/matter';
import type { Player } from './player/player';
import { Bench } from './ui/bench';
import type { Effects } from './world/effects';
import type { Items, Pickup } from './world/items';

const SAVE_KEY = 'funn.bag';

/** Relie le joueur, le sac, l'atelier et le monde. */
export class Game {
  readonly bag: Bag;
  readonly bench: Bench;
  private target: Pickup | null = null;
  private started = false;
  private toastTimer = 0;
  private readonly eye = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly pickButton = document.getElementById('pick') as HTMLButtonElement;

  constructor(
    private readonly player: Player,
    private readonly items: Items,
    private readonly effects: Effects,
    private readonly touch: boolean,
  ) {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(SAVE_KEY);
    } catch {
      /* stockage bloqué : la partie ne sera pas conservée */
    }
    this.bag = Bag.restore(saved);
    this.bag.onChange = () => this.syncBag();
    this.bench = new Bench(this.bag, {
      assemble: (parts) => this.assemble(parts),
      drop: (matter) => this.drop(matter),
      close: () => this.toggleBench(false),
    });
    this.syncBag();

    this.pickButton.addEventListener('click', () => this.pick());
    document.getElementById('open-bench')!.addEventListener('click', () => this.toggleBench(true));
    addEventListener('keydown', (e) => {
      if (!this.started || e.repeat) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        this.toggleBench(!this.bench.open);
      } else if (e.code === 'Escape' && this.bench.open) {
        this.toggleBench(false);
      } else if (e.code === 'KeyE' && !this.bench.open) {
        this.pick();
      }
    });
    // Un clic dans la scène reprend la souris ; pendant l'atelier, il ne doit rien capturer.
    player.setActive(false);
  }

  start(): void {
    this.started = true;
    this.player.setActive(true);
  }

  toggleBench(open: boolean): void {
    if (open === this.bench.open) return;
    this.bench.toggle(open);
    this.player.setActive(!open);
    document.getElementById('open-bench')!.hidden = open;
    document.getElementById('bag')!.hidden = open;
    if (!open && !this.touch) document.getElementById('view')!.requestPointerLock()?.catch?.(() => {});
  }

  update(dt: number, now: number, camera: THREE.PerspectiveCamera): void {
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.forward);
    const target = this.started && !this.bench.open ? this.items.target(this.eye, this.forward) : null;
    if (target !== this.target) {
      this.target = target;
      this.pickButton.hidden = !target;
      if (target) this.pickButton.innerHTML = '<kbd>E</kbd> ';
      if (target) this.pickButton.append(`Ramasser : ${target.matter.name}`);
    }
    this.items.update(dt, this.eye, target, now);
    this.effects.update(dt, now, this.eye, camera);
  }

  private pick(): void {
    if (!this.target) return;
    this.effects.unglow(this.target.object);
    this.bag.add(this.items.collect(this.target));
    this.target = null;
    this.pickButton.hidden = true;
  }

  private syncBag(): void {
    const box = document.getElementById('bag')!;
    box.replaceChildren(
      ...(Object.keys(BASES) as BaseId[]).map((id) => {
        const s = document.createElement('span');
        const n = document.createElement('b');
        n.textContent = String(this.bag.count(id));
        s.append(`${BASES[id].name} `, n);
        return s;
      }),
    );
    const made = this.bag.list().filter((s) => !(s.matter.key in BASES)).reduce((a, s) => a + s.count, 0);
    if (made) box.append(`Objets ${made}`);
    try {
      localStorage.setItem(SAVE_KEY, this.bag.serialize());
    } catch {
      /* idem */
    }
  }

  /** Point au sol devant le joueur. */
  private ahead(distance: number, turn = 0): [number, number] {
    const a = Math.atan2(this.forward.x, this.forward.z) + turn;
    return [this.eye.x + Math.sin(a) * distance, this.eye.z + Math.cos(a) * distance];
  }

  private drop(matter: Matter): void {
    if (!this.bag.take([matter])) return;
    const [x, z] = this.ahead(1.6);
    const p = this.items.drop(matter, x, z);
    const light = matter.props.vivant * matter.props.instabilite;
    if (light > 0.25) this.effects.glow(p.object, 0x4fe0c4, 9 * light);
  }

  private assemble(parts: Matter[]): Assembly | null {
    if (!canAssemble(parts) || !this.bag.take(parts)) return null;
    const result = assemble(parts);
    if (!result.effect) this.bag.add(result.item);
    else this.unleash(result.item, result.effect, parts);
    return result;
  }

  private unleash(item: Matter, { kind, power }: Effect, parts: Matter[]): void {
    const around = (matter: Matter, n: number, growing: boolean) => {
      for (let i = 0; i < n; i++) {
        const [x, z] = this.ahead(1.5 + (i % 3) * 0.5, ((i + 0.5) / n - 0.5) * 2.4);
        this.items.drop(matter, x, z, false, growing);
      }
    };
    switch (kind) {
      case 'embrasement': {
        const [x, z] = this.ahead(2);
        const p = this.items.drop(item, x, z);
        this.items.collect(p);
        this.effects.ignite(p.object, 25 + power * 45, 0.7 + power * 0.5);
        break;
      }
      case 'detonation':
        this.effects.blast();
        this.player.push(this.forward, -3 - power * 4);
        // Une pièce sur deux se retrouve éparpillée, le reste est perdu.
        parts.filter((_, i) => i % 2 === 0).forEach((p, i) => {
          const [x, z] = this.ahead(2.2, i * 0.9 - 0.4);
          this.items.drop(p, x, z);
        });
        break;
      case 'croissance':
        this.bag.add(item);
        around(parts.reduce((a, b) => (b.props.vivant > a.props.vivant ? b : a)), 2 + Math.round(power * 2), true);
        break;
      case 'resonance':
        this.bag.add(item);
        this.effects.reveal(this.items, 12 + power * 20);
        break;
      case 'levitation': {
        this.bag.add(item);
        const seconds = 10 + power * 15;
        this.player.levitate(seconds);
        for (const p of this.items.pickups) if (p.home.distanceTo(this.eye) < 14) p.lift = seconds;
        break;
      }
    }
  }

  toast(text: string): void {
    const el = document.getElementById('toast')!;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('on'), 5000);
  }
}
