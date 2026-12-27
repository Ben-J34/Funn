import * as THREE from 'three/webgpu';
import { assemble, canAssemble, cook, usesOf, type Assembly, type Effect } from './craft/assemble';
import { Bag } from './craft/bag';
import { BASES, type BaseId, type Matter } from './craft/matter';
import { BRANCHES, discovery, type DiscoveryId } from './craft/plans';
import { FLOATS_NEEDED, fitsRaft } from './craft/raft';
import type { Ground, Sound } from './audio/sound';
import { DAWN, type Climate } from './survival/climate';
import { Line, abundance, speciesAt } from './survival/fishing';
import { Vitals } from './survival/vitals';
import type { Player } from './player/player';
import { Bench } from './ui/bench';
import type { Animal, Animals } from './world/animals';
import type { Camp } from './world/camp';
import type { Effects } from './world/effects';
import { ROD, type Items, type Pickup } from './world/items';
import { treeAt } from './world/plants';
import type { Raft } from './world/raft';
import type { Tackle } from './world/tackle';
import { heightAt, slopeAt } from './world/terrain';
import { LADDER, SPOTS, WRECK, deckAt, type SpotId } from './world/wreck';

const SAVE_KEY = 'funn.bag';
const STATE_KEY = 'funn.state';
/** Aptitude minimale pour qu'un geste soit proposé. */
const ABLE = 0.25;
/** Bois qu'un arbre peut donner avant de se reposer. */
const TREE_WOOD = 5;
const FIRE_REACH = 3.6;
const HEARTH = 3;
const TORCH_SECONDS = 240;
/** Un toit protège le joueur, et un feu juste devant. */
const ROOF = 2.2;
const ROOF_FIRE = 3.6;
/** Ce que l'épave garde encore, et la page du journal qui s'y trouve. */
const LOOT: Record<SpotId, { items: [BaseId, number][]; page?: DiscoveryId }> = {
  habitacle: { items: [['cuivre', 1]], page: 'page1' },
  coffre: { items: [['fer', 4], ['bois', 2]], page: 'page2' },
  ecoutille: { items: [['toile', 3], ['cuivre', 2]] },
  barrique: { items: [['os', 2], ['algue', 1]], page: 'page3' },
};
/** Distances de lancer essayées, de la plus belle à la plus courte, et profondeur qu'il faut au bouchon. */
const CASTS = [10, 7.5, 5.5, 4];
const FLOAT_DEPTH = 0.3;
/** Mètres entre deux bruits de pas. */
const STRIDE = { marche: 0.78, course: 1.25 };

interface World {
  player: Player;
  items: Items;
  effects: Effects;
  raft: Raft;
  animals: Animals;
  camp: Camp;
  tackle: Tackle;
  camera: THREE.PerspectiveCamera;
  spawn: THREE.Vector3;
  sea: (x: number, z: number) => number;
  climate: Climate;
  sound: Sound;
}

/** Objet lancé, en vol. */
interface Throw { matter: Matter; object: THREE.Object3D; velocity: THREE.Vector3; damage: number }

/** Geste possible à cet instant avec l'objet tenu. */
interface Gesture { label: string; run: () => void }

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // stockage bloqué : la partie ne sera pas conservée
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* idem */
  }
}

function label(button: HTMLButtonElement, key: string, text: string): void {
  if (button.dataset.text === text) return;
  button.dataset.text = text;
  button.innerHTML = `<kbd>${key}</kbd> `;
  button.append(text);
}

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

  private readonly useButton = document.getElementById('use') as HTMLButtonElement;
  private readonly handButton = document.getElementById('hand') as HTMLButtonElement;
  private readonly vitals = new Vitals();
  private readonly push = new THREE.Vector2();
  private readonly player: Player;
  private readonly items: Items;
  private readonly effects: Effects;
  private readonly raft: Raft;
  private readonly animals: Animals;
  private readonly camp: Camp;
  private readonly tackle: Tackle;
  private line: Line | null = null;
  private readonly rodTip = new THREE.Vector3();
  /** Dernier coin pêché : il se tait un peu plus à chaque prise. */
  private readonly pool = { x: 0, z: 0, tired: 0 };
  private readonly looted = new Set<SpotId>();
  private readonly known = new Set<DiscoveryId>();
  private readonly thrown: Throw[] = [];
  /** Où l'on se réveille : la plage, puis le dernier abri où l'on a dormi. */
  private readonly wake: THREE.Vector2;
  private torchLeft = TORCH_SECONDS;
  private gainTimer = 0;
  private held: Matter | null = null;
  private readonly hand = new THREE.Group();
  private gesture: Gesture | null = null;
  private swing = 0;
  private readonly work = new Map<number, { done: number; left: number }>();
  private saveIn = 5;
  private readonly climate: Climate;
  private readonly sound: Sound;
  private readonly lastStep = new THREE.Vector2();
  private sky = { night: false, clouds: false };
  /** À l'abri de la pluie. */
  sheltered = false;

  constructor(private readonly world: World, private readonly touch: boolean) {
    ({ player: this.player, items: this.items, effects: this.effects, raft: this.raft, animals: this.animals, camp: this.camp, tackle: this.tackle, climate: this.climate, sound: this.sound } = world);
    this.wake = new THREE.Vector2(world.spawn.x, world.spawn.z);
    this.bag = Bag.restore(read(SAVE_KEY));
    this.restoreState();
    this.bag.onChange = () => this.syncBag();
    this.bench = new Bench(this.bag, this.known, {
      assemble: (parts) => this.assemble(parts),
      drop: (matter) => this.drop(matter),
      hold: (matter) => {
        this.hold(matter);
        this.toggleBench(false);
      },
      close: () => this.toggleBench(false),
    });
    this.syncBag();
    world.camera.add(this.hand);

    this.useButton.addEventListener('click', () => this.use());
    this.handButton.addEventListener('click', () => this.cycle(1));
    addEventListener('wheel', (e) => this.started && !this.bench.open && this.cycle(Math.sign(e.deltaY)), { passive: true });
    addEventListener('mousedown', (e) => {
      if (e.button === 0 && document.pointerLockElement) this.use();
    });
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
      } else if (e.code === 'KeyF' && !this.bench.open) {
        this.use();
      } else if (e.code === 'KeyR' && !this.bench.open) {
        this.cycle(1);
      }
    });
    // Un clic dans la scène reprend la souris ; pendant l'atelier, il ne doit rien capturer.
    this.player.setActive(false);
  }

  start(): void {
    this.started = true;
    this.player.setActive(true);
  }

  toggleBench(open: boolean): void {
    if (open === this.bench.open) return;
    this.bench.toggle(open);
    this.player.setActive(!open);
    this.handButton.hidden = open;
    document.getElementById('open-bench')!.hidden = open;
    document.getElementById('bag')!.hidden = open;
    if (!open && !this.touch) document.getElementById('view')!.requestPointerLock()?.catch?.(() => {});
  }

  /** Avant le joueur : le radeau bouge, puis porte celui qui est dessus. */
  sail(dt: number, now: number): void {
    const steering = this.player.aboard && this.started && !this.bench.open;
    this.raft.update(dt, steering ? this.player.heading(this.push) : null, now);
  }

  update(dt: number, now: number): void {
    const { camera, sea } = this.world;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.forward);
    const free = this.started && !this.bench.open;
    this.target = free ? this.items.target(this.eye, this.forward) : null;
    const reach = this.target ? `Ramasser : ${this.target.matter.name}` : free ? (this.raftStep() ?? this.searchStep()?.label ?? this.bedStep()) : null;
    this.pickButton.hidden = !reach;
    if (reach) label(this.pickButton, 'E', reach);
    this.gesture = free ? this.findGesture() : null;
    this.useButton.hidden = !this.gesture;
    if (this.gesture) label(this.useButton, 'F', this.gesture.label);

    this.swing = Math.max(0, this.swing - dt * 2.2);
    const s = Math.sin(this.swing * Math.PI);
    // Au tactile, les boutons occupent le coin droit : la main se tient plus au centre.
    this.hand.position.set((this.touch ? 0.17 : 0.34) - s * 0.12, (this.touch ? -0.24 : -0.3) + Math.sin(now * 1.6) * 0.006 - s * 0.05, -0.62 - s * 0.16);
    this.hand.rotation.set(0.35 - s * 1.1, 0.9, 0.15);

    if (this.started) {
      this.live(dt);
      this.weather(dt);
      this.listen();
    }
    this.fly(dt);
    this.fish(dt, now, free);
    this.animals.update(dt, now, this.eye, this.player.running, !this.climate.night && this.climate.rain < 0.3);
    this.items.update(dt, this.eye, this.target, now, sea);
    this.effects.update(dt, now, this.eye, camera, (x, z) => this.wear(x, z));
  }

  /** Un feu à découvert se consume bien plus vite sous la pluie ; un toit proche l'en protège. */
  private wear(x: number, z: number): number {
    return this.camp.near('abri', x, z, ROOF_FIRE) ? 1 : 1 + 3 * this.climate.rain;
  }

  /** Fait passer le temps, et prévient sobrement quand le ciel tourne. */
  private weather(dt: number): void {
    const c = this.climate;
    c.update(dt);
    const p = this.player.position;
    this.sheltered = !this.player.aboard && !!this.camp.near('abri', p.x, p.z, ROOF);
    const dusk = c.sun[1] < 0.12 && c.days % 1 > 0.5, clouds = c.clouds > 0.3;
    if (dusk && !this.sky.night) this.toast('Le jour baisse. La nuit sera froide.');
    else if (clouds && !this.sky.clouds) this.toast('Le vent tourne. Ça sent la pluie.');
    this.sky = { night: dusk, clouds };
  }

  /** Règle le paysage sonore d'après le lieu, et fait entendre les pas. */
  private listen(): void {
    const p = this.player.position, { climate, sound } = this, onWreck = this.player.perched;
    const h = heightAt(p.x, p.z);
    const side = (x: number, z: number) => {
      const d = Math.hypot(x, z) * Math.hypot(this.forward.x, this.forward.z) || 1;
      return (this.forward.x * z - this.forward.z * x) / d;
    };
    const fire = this.effects.fireNear(p, 14), at = fire?.mesh.position;
    sound.update({
      sea: 1 / (1 + Math.max(0, h - 0.6) * 0.3),
      seaPan: side(p.x, p.z),
      wind: 0.35 + Math.min(0.35, Math.max(0, h) * 0.03) + 0.6 * climate.clouds,
      rain: climate.rain * (this.sheltered ? 0.6 : 1),
      fire: at ? 1 / (1 + (Math.hypot(at.x - p.x, at.z - p.z) / 2.2) ** 2) : 0,
      firePan: at ? side(at.x - p.x, at.z - p.z) : 0,
      night: climate.night,
    });

    const gone = Math.hypot(p.x - this.lastStep.x, p.z - this.lastStep.y), { running } = this.player;
    if (gone < (running ? STRIDE.course : STRIDE.marche)) return;
    this.lastStep.set(p.x, p.z);
    const floor = this.items.groundAt(p.x, p.z);
    // Porté par le radeau, en l'air, ou déplacé d'un bond : pas de bruit de pas.
    if (gone > 3 || this.player.aboard || this.eye.y - floor > 2.1) return;
    const ground: Ground = onWreck ? 'bois' : h < -0.05 ? 'eau' : floor > h + 0.1 || slopeAt(p.x, p.z) > 0.7 ? 'roche' : h > 2.6 ? 'herbe' : 'sable';
    sound.step(ground, running);
  }

  /** Froid, faim, et ce qu'on en voit. */
  private live(dt: number): void {
    const p = this.player.position;
    const depth = this.player.aboard || this.player.perched ? 0 : Math.max(0, -heightAt(p.x, p.z));
    const v = this.vitals;
    const torch = this.held?.plan === 'torche';
    const exposure = (this.sheltered ? 0.15 : this.climate.chill) * (this.owns('manteau') ? 0.45 : 1) * (torch ? 0.5 : 1);
    const fainted = v.update(dt, { depth, exposure, nearFire: !!this.effects.fireNear(p, FIRE_REACH) });
    if (torch && (this.torchLeft -= dt * (this.sheltered ? 1 : 1 + 2 * this.climate.rain)) <= 0) {
      this.torchLeft = TORCH_SECONDS;
      this.spend(this.held!);
      this.toast('La torche s’éteint, consumée.');
    }
    this.player.canRun = v.canRun;
    for (const [id, value] of [['warmth', v.warmth], ['food', v.food]] as const) {
      const el = document.getElementById(id)!;
      el.classList.toggle('low', value < 0.25);
      (el.lastElementChild as HTMLElement).style.setProperty('--v', value.toFixed(2));
    }
    document.getElementById('cold')!.style.opacity = String(Math.max(0, 1 - v.warmth / 0.35).toFixed(2));
    if (fainted) {
      replay('faint');
      this.climate.rest();
      this.raft.goHome();
      this.player.land(this.wake.x, this.wake.y);
      this.toast('Le froid t’a pris. Tu reprends conscience, transi.');
    }
    if (this.player.aboard && Math.hypot(p.x - WRECK.x, p.z - WRECK.z) < 27) this.discover('epave');
    if ((this.saveIn -= dt) <= 0) this.saveState();
  }

  /** Embarquer, débarquer, monter à l'épave ou en redescendre, si c'est possible ici. */
  private raftStep(): string | null {
    const r = this.raft, at = r.group.position, { foot, top } = LADDER;
    if (this.player.perched) return Math.hypot(top.x - this.eye.x, top.z - this.eye.z) < 1.9 ? 'Regagner le radeau' : null;
    if (this.player.aboard && Math.hypot(foot.x - at.x, foot.z - at.z) < 6.5) return 'Monter à bord';
    if (this.player.aboard) return r.depth < 1 ? 'Débarquer' : null;
    return r.state.ready && Math.hypot(at.x - this.eye.x, at.z - this.eye.z) < 3 ? 'Embarquer' : null;
  }

  /** Ce qui reste à fouiller devant soi, à bord de l'épave. */
  private searchStep(): { id: SpotId; label: string } | null {
    if (!this.player.perched) return null;
    const flat = Math.hypot(this.forward.x, this.forward.z) || 1;
    for (const s of SPOTS) {
      const x = s.at.x - this.eye.x, z = s.at.z - this.eye.z, d = Math.hypot(x, z);
      if (this.looted.has(s.id) || d > 2.2 || (x * this.forward.x + z * this.forward.z) / (d * flat) < 0.55) continue;
      return { id: s.id, label: `Fouiller ${s.name}` };
    }
    return null;
  }

  private search(id: SpotId): void {
    const { items, page } = LOOT[id];
    this.looted.add(id);
    this.sound.play('fouiller');
    for (const [base, n] of items) this.bag.add(BASES[base], n);
    this.announce(items.map(([base, n]) => `+ ${n} ${BASES[base].name}`).join('   '));
    if (page) this.discover(page);
    this.saveState();
  }

  /** Suit la ligne : ce qui mord, ce qui s'échappe, et quand il faut la rentrer. */
  private fish(dt: number, now: number, free: boolean): void {
    this.pool.tired = Math.max(0, this.pool.tired - dt / 70);
    if (this.line) {
      const { x, z } = this.tackle.at, away = Math.hypot(x - this.eye.x, z - this.eye.z);
      if (!free || this.held?.plan !== 'canne' || away > 14 || away < 1.5) this.reel();
    }
    if (this.line) {
      const event = this.line.update(dt);
      if (event === 'fremit') this.sound.play('fremit');
      else if (event === 'prise') this.sound.play('plouf');
      else if (event === 'echappe') this.toast('Trop tard : il a filé.');
      this.hand.children[0].localToWorld(this.rodTip.set(ROD / 2, 0.03, 0));
    }
    this.tackle.update(dt, now, this.line?.phase ?? null, this.rodTip, this.eye, this.world.sea);
  }

  private reel(): void {
    this.line = null;
    this.tackle.hide();
  }

  /** Eau assez profonde devant soi pour y poser un bouchon. */
  private waterAhead(): [number, number] | null {
    for (const d of CASTS) {
      const [x, z] = this.ahead(d);
      if (this.items.groundAt(x, z) < -FLOAT_DEPTH) return [x, z];
    }
    return null;
  }

  private castLine(x: number, z: number): void {
    const pool = this.pool, c = this.climate;
    if (Math.hypot(pool.x - x, pool.z - z) > 12) Object.assign(pool, { x, z, tired: 0 });
    this.line = new Line(abundance({ depth: -heightAt(x, z), sun: c.sun[1], rain: c.rain, tired: pool.tired }));
    this.tackle.cast(x, z);
    this.sound.play('lancer');
  }

  private strike(): void {
    const result = this.line!.strike();
    const { x, z } = this.tackle.at;
    this.reel();
    if (result === 'effarouche') return this.toast('Trop tôt. Ce n’était qu’un frémissement.');
    if (result === 'rien') return;
    const m = BASES[speciesAt(-heightAt(x, z), this.climate.night, Math.random())];
    this.pool.tired++;
    this.sound.play('eau');
    this.tackle.land(m);
    this.gain(m);
    this.discover('peche');
  }

  private bedStep(): string | null {
    const p = this.player.position;
    return this.camp.near('abri', p.x, p.z, 2.4) ? 'Dormir' : null;
  }

  private sleep(): void {
    const p = this.player.position, bed = this.camp.near('abri', p.x, p.z, 2.4);
    if (!bed) return;
    replay('faint');
    const night = this.climate.sun[1] < 0.12;
    this.vitals.sleep();
    this.climate.rest();
    this.wake.set(bed.x, bed.z);
    this.work.clear();
    this.toast(night ? 'Tu dors jusqu’au matin. C’est ici que tu te réveilleras désormais.' : 'Tu te reposes un moment, à l’abri du vent. C’est ici que tu te réveilleras désormais.');
    this.saveState();
  }

  private owns(plan: string): boolean {
    return this.bag.list().some((s) => s.matter.plan === plan);
  }

  /** Inscrit une trouvaille au carnet, une seule fois. */
  private discover(id: DiscoveryId): void {
    if (this.known.has(id)) return;
    this.known.add(id);
    const d = discovery(id);
    this.toast(`Découverte : ${d.name}. ${d.note}`);
    this.sound.play('decouverte');
    this.saveState();
  }

  /** Met au sac et l'annonce d'un mot. */
  private gain(m: Matter): void {
    this.sound.play('prendre');
    this.bag.add(m);
    this.announce(`+ ${m.name} (${this.bag.count(m.key)})`);
  }

  private announce(text: string): void {
    const el = document.getElementById('bag')!;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.gainTimer);
    this.gainTimer = window.setTimeout(() => el.classList.remove('on'), 2200);
  }

  private pick(): void {
    if (this.target) {
      this.effects.unglow(this.target.object);
      const matter = this.items.collect(this.target);
      this.target = null;
      this.gain(matter);
      if (!this.held) this.hold(matter);
      return;
    }
    const step = this.raftStep();
    if (!step) {
      const found = this.searchStep();
      return found ? this.search(found.id) : this.sleep();
    }
    if (step === 'Monter à bord') {
      this.player.climb(LADDER.top, deckAt);
      this.sound.play('batir');
      this.discover('bord');
      return;
    }
    if (step === 'Regagner le radeau') return this.player.board(this.raft.group);
    if (step === 'Embarquer') this.player.board(this.raft.group);
    else this.player.land(this.raft.group.position.x, this.raft.group.position.z);
  }

  private hold(matter: Matter | null): void {
    this.effects.unglow(this.hand);
    this.held = matter;
    this.hand.clear();
    label(this.handButton, 'R', matter?.name ?? 'Mains vides');
    if (!matter) return;
    const o = this.items.mesh(matter);
    o.traverse((c) => (c.castShadow = false));
    // La lance se tient pointe en avant, à longueur de bras.
    o.scale.setScalar(matter.plan === 'flotteur' ? 0.22 : matter.plan ? 0.62 : 0.5);
    if (matter.plan === 'lance') o.rotation.y = Math.PI / 2 - 0.9 + 0.12;
    // La canne aussi, mais levée, tenue près du talon.
    if (matter.plan === 'canne') {
      o.rotation.set(0, Math.PI / 2 - 0.9 + 0.2, 0.75, 'YXZ');
      o.position.set(0.16, 0.3, -0.12);
    }
    this.hand.add(o);
    const light = usesOf(matter).eclairer;
    if (matter.plan === 'torche') {
      this.hand.add(this.effects.flame(0.13, 0.36 * 0.62));
      this.effects.glow(this.hand, 0xff8a3c, 5, Infinity, 0.3);
    } else if (light > ABLE) this.effects.glow(this.hand, 0x4fe0c4, 7 * light);
  }

  /** Objet suivant du sac, en passant par les mains vides. */
  private cycle(step: number): void {
    const all = [null, ...this.bag.list().map((s) => s.matter)];
    const i = all.findIndex((m) => m?.key === this.held?.key);
    this.hold(all[(Math.max(0, i) + step + all.length) % all.length]);
  }

  private use(): void {
    if (this.swing > 0 || this.bench.open || !this.gesture) return;
    this.swing = 1;
    this.gesture.run();
  }

  /** Le geste découle des aptitudes de l'objet et de ce qui est devant le joueur. */
  private findGesture(): Gesture | null {
    const m = this.held;
    if (!m) return null;
    const uses = usesOf(m);
    const { x, z } = this.player.position;
    const ashore = !this.player.aboard && !this.player.perched;

    if (m.plan === 'canne') {
      if (this.line) return { label: this.line.phase === 'prise' ? 'Ferrer !' : 'Ramener la ligne', run: () => this.strike() };
      const water = this.waterAhead();
      return water && { label: 'Lancer la ligne', run: () => this.castLine(...water) };
    }

    const bite = Math.max(uses.trancher, uses.frapper * 0.6);
    const prey = this.animals.within(this.eye, this.forward, m.plan === 'lance' ? 2.8 : 1.9);
    if (prey && bite > ABLE) return { label: `Frapper le ${prey.kind.name}`, run: () => this.wound(prey, bite * 1.3) };

    const fire = this.effects.fireNear(this.eye, 2.6);
    if (fire) {
      const cooked = cook(m);
      if (cooked) return { label: 'Cuire', run: () => this.roast(m, cooked) };
      if (!m.plan && m.props.inflammabilite > 0.3) {
        return { label: 'Nourrir le feu', run: () => this.spend(m) && this.effects.feed(fire, burnTime(m) * this.shielded(fire.mesh.position.x, fire.mesh.position.z)) };
      }
    }
    const tree = treeAt(this.eye, this.forward);
    if (tree >= 0 && bite > ABLE) return { label: 'Entailler l’arbre', run: () => this.chop(tree, m.plan === 'hache' ? bite * 1.8 : bite) };

    if (ashore) {
      if (m.plan === 'abri' || m.plan === 'foyer') return { label: `Bâtir : ${m.name}`, run: () => this.build(m) };
      const at = this.raft.group.position;
      if (this.raft.exists) {
        const near = Math.hypot(at.x - this.eye.x, at.z - this.eye.z) < 3.4;
        if (near && !this.raft.full && fitsRaft(m)) return { label: 'Fixer au radeau', run: () => this.extendRaft(m) };
      } else if (m.plan === 'flotteur') {
        return heightAt(x, z) < 0.4
          ? { label: 'Mettre à l’eau', run: () => this.extendRaft(m) }
          : { label: 'Mettre à l’eau', run: () => this.toast('Il faut l’apporter au bord de la plage.') };
      }
    }
    if (uses.nourrir > ABLE && uses.nourrir >= uses.bruler && !m.plan) return { label: 'Manger', run: () => this.eat(m, uses.nourrir) };
    if (ashore && m.plan === 'torche') return { label: 'Allumer un feu', run: () => this.light(this.bag.list().map((s) => s.matter).find((k) => !k.plan && usesOf(k).bruler > 0.35) ?? null, true) };
    if (ashore && uses.bruler > 0.35 && !m.plan) return { label: 'Allumer un feu', run: () => this.light(m, false) };
    if (m.plan === 'lance') return { label: 'Lancer', run: () => this.hurl(m, 1.1, 14) };
    if (m.props.durete >= 0.65 && !m.plan) return { label: 'Lancer', run: () => this.hurl(m, 0.5, 11) };
    return null;
  }

  /** Le foyer protège les flammes du vent. */
  private shielded(x: number, z: number): number {
    return this.camp.near('foyer', x, z, 1) ? HEARTH : 1;
  }

  private build(m: Matter): void {
    const [x, z] = this.ahead(m.plan === 'abri' ? 2.6 : 1.7);
    if (heightAt(x, z) < 0.6) return this.toast('Trop près de l’eau : la marée l’emporterait.');
    if (slopeAt(x, z) > 0.45) return this.toast('Le sol est trop pentu ici.');
    if (this.camp.near(m.plan as 'abri' | 'foyer', x, z, 2.5)) return this.toast('Il y en a déjà un ici.');
    if (!this.spend(m)) return;
    this.sound.play('batir');
    this.camp.place({ matter: m, x, z, yaw: Math.atan2(this.eye.x - x, this.eye.z - z) });
    this.saveState();
  }

  private wound(a: Animal, damage: number): void {
    this.sound.play('frapper');
    if (!this.animals.hurt(a, damage)) return;
    const { x, z } = a.object.position;
    this.items.drop(BASES.chair, x, z);
    if (a.species === 'crabe') return;
    if (!this.bag.list().some((s) => usesOf(s.matter).trancher >= 0.4)) {
      return this.toast('Sans lame, tu ne sauves qu’un peu de chair.');
    }
    this.items.drop(BASES.chair, x + 0.3, z + 0.2);
    this.items.drop(BASES.peau, x - 0.35, z + 0.15);
    this.items.drop(BASES.os, x + 0.1, z - 0.35);
    this.discover('depouille');
  }

  private roast(raw: Matter, cooked: Matter): void {
    if (!this.spend(raw)) return;
    this.sound.play('cuire');
    this.gain(cooked);
    this.hold(cooked);
    this.discover('cuisson');
  }

  private hurl(m: Matter, damage: number, speed: number): void {
    if (!this.spend(m)) return;
    this.sound.play('lancer');
    const object = this.items.mesh(m);
    object.position.copy(this.eye).addScaledVector(this.forward, 0.6);
    object.position.y -= 0.12;
    this.effects.group.add(object);
    const velocity = this.forward.clone().multiplyScalar(speed);
    velocity.y += 1.4;
    this.thrown.push({ matter: m, object, velocity, damage });
  }

  private fly(dt: number): void {
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const t = this.thrown[i], p = t.object.position, steps = Math.ceil(dt / 0.015);
      let landed = false;
      for (let k = 0; k < steps && !landed; k++) {
        t.velocity.y -= (9.8 * dt) / steps;
        p.addScaledVector(t.velocity, dt / steps);
        const prey = this.animals.hitBy(p);
        if (prey) this.wound(prey, t.damage);
        landed = !!prey || p.y <= this.items.groundAt(p.x, p.z) || p.y < -0.4;
      }
      if (t.matter.plan) t.object.rotation.set(0, Math.atan2(t.velocity.x, t.velocity.z) - Math.PI / 2, Math.atan2(t.velocity.y, Math.hypot(t.velocity.x, t.velocity.z)), 'YXZ');
      else t.object.rotation.x += dt * 9;
      if (!landed) continue;
      this.effects.group.remove(t.object);
      this.thrown.splice(i, 1);
      // Le ressac ramène ce qui tombe à la mer.
      let { x, z } = p;
      for (let k = 0; k < 300 && this.items.groundAt(x, z) < 0.05; k++) {
        const r = Math.hypot(x, z);
        x -= (x / r) * 0.5;
        z -= (z / r) * 0.5;
      }
      this.items.drop(t.matter, x, z);
    }
  }

  private spend(m: Matter): boolean {
    return this.bag.take([m]);
  }

  private chop(tree: number, bite: number): void {
    const w = this.work.get(tree) ?? { done: 0, left: TREE_WOOD };
    this.work.set(tree, w);
    if (w.left === 0) return this.toast('Cet arbre n’a plus rien à céder.');
    this.sound.play('entailler');
    w.done += bite * 0.6;
    if (w.done < 1) return;
    w.done = 0;
    w.left--;
    const [x, z] = this.ahead(1.1, (w.left % 2 ? 1 : -1) * 0.9);
    this.items.drop(BASES.bois, x, z);
    if (w.left % 2) this.items.drop(BASES.resine, x + 0.4, z + 0.3);
  }

  private eat(m: Matter, nourishment: number): void {
    if (!this.spend(m)) return;
    this.vitals.eat(nourishment);
    this.sound.play('manger');
    // Le vivant instable continue de vivre, une fois avalé.
    if (m.props.instabilite * m.props.vivant < 0.4) return;
    this.player.levitate(7);
    this.toast('Ça remue encore. Tes pieds pèsent soudain moins lourd.');
  }

  private light(m: Matter | null, lit: boolean): void {
    if (!m) return this.toast('Rien à enflammer dans le sac.');
    let [x, z] = this.ahead(1.6);
    const hearth = this.camp.near('foyer', x, z, 1.4);
    if (hearth) ({ x, z } = hearth);
    if (heightAt(x, z) < 0.35) return this.toast('Trop humide. La braise se noie.');
    if (this.climate.rain > 0.3 && !this.camp.near('abri', x, z, ROOF_FIRE)) return this.toast('La pluie noie la braise. Il faudrait un toit.');
    // Une étincelle naît de deux choses dures ; le sac en contient-il ?
    const hard = this.bag.list().flatMap((s) => (s.count > 1 ? [s.matter, s.matter] : [s.matter])).map((k) => k.props.durete).sort((a, b) => b - a);
    if (!lit && (hard[0] ?? 0) * (hard[1] ?? 0) < 0.5) return this.toast('Rien à faire jaillir : il manque une étincelle.');
    if (!this.spend(m)) return;
    this.sound.play('allumer');
    const p = this.items.drop(m, x, z);
    this.items.collect(p);
    this.effects.ignite(p.object, burnTime(m) * this.shielded(x, z), 0.55 + 0.3 * m.props.inflammabilite);
    this.discover('feu');
  }

  private extendRaft(m: Matter): void {
    if (!this.raft.exists && !this.raft.launch(...this.ahead(1.5))) return this.toast('La mer brise trop fort ici.');
    if (!this.spend(m)) return;
    this.sound.play('eau');
    const wasReady = this.raft.state.ready;
    this.raft.add(m);
    const { floats, ready } = this.raft.state;
    if (ready && !wasReady) {
      if (this.known.has('radeau')) this.toast('Il flotte, et il tient.');
      this.discover('radeau');
    } else if (!ready) {
      this.toast(floats < FLOATS_NEEDED ? 'Les vagues passent encore par-dessus.' : 'Il flotte, mais les flotteurs jouent entre eux : il faut les lier.');
    }
    this.saveState();
  }

  private saveState(): void {
    this.saveIn = 5;
    const { warmth, food } = this.vitals, { home, parts } = this.raft;
    write(STATE_KEY, JSON.stringify({
      warmth, food, days: this.climate.days, looted: [...this.looted], raft: { x: home.x, z: home.y, parts }, known: [...this.known], camp: this.camp.built, wake: this.wake.toArray(),
    }));
  }

  private restoreState(): void {
    try {
      const s = JSON.parse(read(STATE_KEY) ?? 'null');
      if (!s) return;
      if (s.warmth > 0 && s.warmth <= 1) this.vitals.warmth = Math.max(0.3, s.warmth);
      if (s.food >= 0 && s.food <= 1) this.vitals.food = s.food;
      if (s.days >= DAWN && s.days < 1e6) this.climate.days = s.days;
      for (const { id } of SPOTS) if (s.looted?.includes(id)) this.looted.add(id);
      const ids = new Set(BRANCHES.flatMap((b) => b.items.map((d) => d.id)));
      for (const id of s.known) if (ids.has(id)) this.known.add(id);
      for (const b of s.camp) this.camp.place(b);
      this.wake.fromArray(s.wake);
      if (s.raft.parts.length && this.raft.launch(s.raft.x, s.raft.z)) s.raft.parts.forEach((m: Matter) => this.raft.add(m));
    } catch {
      /* sauvegarde illisible : on repart de zéro */
    }
  }

  private syncBag(): void {
    write(SAVE_KEY, this.bag.serialize());
    if (!this.held || !this.bag.count(this.held.key)) this.hold(null);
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
    this.sound.play(result.effect ? CUES[result.effect.kind] : 'assembler');
    if (!result.effect) this.bag.add(result.item);
    else this.unleash(result.item, result.effect, parts);
    if (result.plan) this.discover(result.plan.id);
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
    this.toastTimer = window.setTimeout(() => el.classList.remove('on'), Math.max(5000, text.length * 65));
  }
}

const CUES = { embrasement: 'allumer', detonation: 'detonation', croissance: 'croissance', resonance: 'resonance', levitation: 'levitation' } as const;

/** Secondes de flamme que donne une matière. */
const burnTime = (m: Matter) => 25 + 110 * usesOf(m).bruler * Math.sqrt(m.mass);

/** Rejoue l'animation d'un voile plein écran. */
function replay(id: string): void {
  const el = document.getElementById(id)!;
  el.classList.remove('on');
  void el.offsetWidth;
  el.classList.add('on');
}
