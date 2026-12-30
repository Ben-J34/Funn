import * as THREE from 'three/webgpu';
import { assemble, canAssemble, cook, portionsOf, usesOf, type Assembly, type Effect } from './craft/assemble';
import { Bag } from './craft/bag';
import { BELT_SIZE, BELT_WIDE, Belt } from './craft/belt';
import { BASES, type BaseId, type Matter } from './craft/matter';
import { BRANCHES, ROLE_INFO, discovery, fits, rolesOf, type DiscoveryId } from './craft/plans';
import { bake, filled, heatOf, milked, skinned, smoke } from './craft/kiln';
import { CRAFTS, FLOATS_NEEDED, craftOf, fitsRaft, isFloat, isHull, isRaftPart, isTrim, raftSpot, type Hull } from './craft/raft';
import { FORM_NAMES, formsOf, heart } from './craft/frame';
import { advice, kindOf, placeFor, slotOf, type ShelterState } from './craft/shelter';
import { familyOf, isTool } from './craft/sort';
import { might, stamina } from './craft/make';
import { DULLEST, dulled, edged, honed, keenness, lasts, THINNEST, wearOf } from './craft/wear';
import type { Ground, Sound } from './audio/sound';
import { REFUSALS, atSea, eatenOnTheWay, epilogue, obstacle, passage, rations, sideOf, tooHeavy, weigh } from './survival/voyage';
import type { Sight } from './core/rhythm';
import { SAVE_KEY, STATE_KEY, crossTo, leaveWith, load, read, write, type Place, type Save } from './survival/save';
import { Chart, outlook, rarities, signsOf } from './survival/atlas';
import type { Climate } from './survival/climate';
import { FLOOD, LOGS, OMENS, TRACES, buried, washedUp, type Haul } from './survival/events';
import { DRIFT, PLOT, mingle, reap, sprouts, type Crop } from './survival/garden';
import { chronicle, murmur, hear } from './survival/stones';
import { isVariety } from './craft/breed';
import type { Property } from './craft/matter';
import type { Awakening } from './world/awakening';
import { ageHue } from './world/awake';
import { Diary, wakes } from './survival/diary';
import { STOCK, feed, founded, given, hungry, room, take, tempts, type Herd, type Stock } from './survival/herd';
import { GULP, HEAD, PIPE, SIP, SKIN, endOf, isPipe, lay, tapNear } from './survival/water';
import { spoils, wasted } from './survival/hunt';
import { ASTIR, TURNS, almanac, bite as frost, gloom, seasonOf, shoals, vigour, yearAt, type Season } from './survival/seasons';
import { BEASTS, Bestiary, isFish, weight, type BeastId } from './survival/bestiary';
import { FISHES, Line, abundance, speciesAt, weigh as weighFish, type Spot } from './survival/fishing';
import { Vitals } from './survival/vitals';
import { KNACKS, ahead as next, eraName, eraOf, mastery, offer, type Knack } from './survival/eras';
import { LODE_NAMES, bite as dent } from './survival/lodes';
import { haggle } from './survival/barter';
import { Gait } from './player/gait';
import type { Hand, Motion } from './player/hand';
import type { Player } from './player/player';
import { BeltBar } from './ui/beltBar';
import { Bench, SHELVES, type Page } from './ui/bench';
import type { Sheet } from './ui/chart';
import { sketch } from './world/generate';
import { keepFullscreen } from './ui/screen';
import type { Thumbs } from './ui/thumbs';
import { FALL, sense, type Animal, type Animals, type Pen } from './world/animals';
import { SHOAL, WRECKAGE, type Arrivals } from './world/arrivals';
import { Builder, type Plan } from './player/builder';
import type { Camp, Structure } from './world/camp';
import type { Vein, Veins } from './world/veins';
import { lampLit, nightLit } from './world/finds';
import { PEN, lampAt } from './world/homestead';
import { EBB, cleanAt, ebb, mangroveAt, seaAt } from './world/tide';
import type { Settlers } from './world/hamlet';
import { landingOf, moorages, planksOf } from './world/moorage';
import { JETTY } from './world/steading';
import { isVillager, stores } from './survival/village';
import { TITLES, gathered, tally, untouched } from './survival/works';
import type { Effects } from './world/effects';
import type { Items, Pickup } from './world/items';
import type { Folk } from './world/folk';
import type { Forest, Trunk } from './world/forest';
import { HEARTH as HEARTHSIDE, SIGHTS } from './world/grande';
import { isle, isleOf, type IsleId } from './world/isle';
import { plan } from './world/large';
import { layRelic } from './world/relics';
import { RELIC_NOTES, farId, farNumber, farOf, routes } from './survival/isles';
import { Wild } from './survival/wild';
import { EASED, type Town } from './survival/callers';
import { SMOKE, cargo, colonyOf, smoking, townSeed } from './survival/neighbours';
import { settleTrees } from './world/plants';
import type { Raft } from './world/raft';
import type { Swarms } from './world/swarms';
import { fishOf, type Tackle } from './world/tackle';
import { bodyOf, fall, swim, type Body } from './world/motion';
import { bounce, touch, type Vec } from './world/solids';
import { wind } from './world/wind';
import { CREEP, canStalk, quiet, scentOf, surprise, windWord } from './survival/stalk';
import { wrap } from './world/steer';
import { calm, freshAt, heightAt, jungle, meadow, shoreZ, slopeAt, springAt } from './world/terrain';
import { LADDER, SPOTS, WRECK, WRECKED, deckAt, type SpotId } from './world/wreck';
import { walker } from './world/crop';

/** Aptitude minimale pour qu'un geste soit proposé. */
const ABLE = 0.25;
/** Bois qu'un arbre peut donner avant de se reposer, et ce qui tombe avec. */
const TREE_GIFT: Record<Trunk['species'], { wood: number; stem?: BaseId; extra: BaseId }> = {
  pin: { wood: 5, extra: 'resine' },
  geant: { wood: 6, extra: 'liane' },
  arborescente: { wood: 2, extra: 'fougere' },
  palmier: { wood: 3, extra: 'fougere' },
  bambou: { wood: 6, stem: 'bambou', extra: 'bambou' },
  paletuvier: { wood: 4, extra: 'liane' },
};
/** Ce qu'une vraie lame d'abattage ajoute au coup. */
const EDGE: Partial<Record<string, number>> = { hache: 1.8, coupecoupe: 3, cognee: 9.5 };
/** Coups de houe pour ouvrir une parcelle. */
const STROKES = 3;
/** Objets laissés au sol que l'on retrouve d'une partie à l'autre, les plus récents d'abord. */
const MAX_LEFT = 120;
const FIRE_REACH = 3.6;
const HEARTH = 3;
const TORCH_SECONDS = 240;
/** Ce que brûle une lanterne avec une poix. */
const LAMP_SECONDS = 900;
/** Champ de vision, à l'œil nu puis dans la longue-vue, et portée d'un ramassage au panier. */
const [WIDE, NARROW] = [68, 13];
const SWEEP = 2.8;
/** Coups de pelle pour vider une marque. */
const DIGS = 2;
/** Un toit protège le joueur, et un feu juste devant. */
const ROOF = 2.2;
const ROOF_FIRE = 3.6;
/** Ce que l'épave garde encore, et la page du journal qui s'y trouve. */
const LOOT: Record<SpotId, { items: [BaseId, number][]; page?: DiscoveryId }> = {
  habitacle: { items: [['cuivre', 1]], page: 'page1' },
  coffre: { items: [['fer', 4], ['bois', 2]], page: 'page2' },
  ecoutille: { items: [['toile', 3], ['cuivre', 2]] },
  barrique: { items: [['os', 2], ['algue', 1]], page: 'page3' },
  mat: { items: [['toile', 1]], page: 'cap' },
};
/** Distances de lancer essayées, de la plus belle à la plus courte, et profondeur qu'il faut au bouchon. */
const CASTS = [10, 7.5, 5.5, 4];
const FLOAT_DEPTH = 0.3;
/** Certains supportent mal que l'image oscille. */
const STEADY = matchMedia('(prefers-reduced-motion: reduce)').matches;

interface World {
  player: Player;
  items: Items;
  effects: Effects;
  raft: Raft;
  animals: Animals;
  camp: Camp;
  forest: Forest;
  tackle: Tackle;
  camera: THREE.PerspectiveCamera;
  spawn: THREE.Vector3;
  sea: (x: number, z: number) => number;
  climate: Climate;
  sound: Sound;
  thumbs: Thumbs;
  hand: Hand;
  /** Ceux qui vivent ici, s'il y en a. */
  folk: Folk | null;
  /** Ceux qui s'installent autour de ton grenier. */
  settlers: Settlers | null;
  swarms: Swarms;
  /** Ce que l'île amène certains jours. */
  arrivals: Arrivals;
  /** Les filons qui affleurent. */
  veins: Veins;
  /** Le cercle de pierres et ce que l'île devient. */
  awakening: Awakening | null;
}

/** Ce que l'on remarque quand l'île reçoit un don : la première fois, puis les suivantes. */
const CHANGES: Record<Property, [string, string]> = {
  durete: ['Un grondement, très bas. Dans la falaise, des veines se dessinent ; tes coups porteront mieux.', 'Le roc craque et s’éclaire un peu plus. L’île se fait de pierre.'],
  inflammabilite: ['Le sol tiédit sous toi. Au loin, la montagne éteinte fume.', 'La montagne rougeoie de plus belle. Les nuits seront moins froides, et les feux plus longs.'],
  souplesse: ['Le bruit des vagues change. Cette nuit, regarde la mer.', 'L’eau s’éclaire un peu plus. Le poisson suit.'],
  vivant: ['Entre les pierres, des tiges lèvent à vue d’œil. Ce que tu sèmes ira plus vite.', 'La floraison gagne du terrain vers la plaine.'],
  instabilite: ['Tes cheveux se dressent. Cette nuit, regarde le ciel.', 'L’air crépite. Ce qui se croise donnera plus de surprises.'],
};

/** Objet lancé, en vol. */
interface Throw { matter: Matter; body: Body; /** Temps passé dans l'eau ; a-t-il déjà touché quelque chose ? */ wet: number; knocked: boolean; object: THREE.Object3D; velocity: THREE.Vector3; damage: number; /** Déjà frappé quelqu'un ou une bête. */ spent: boolean; /** Temps passé presque immobile, et en tout. */ rest: number; age: number }

/** Geste possible à cet instant avec l'objet tenu. */
interface Gesture {
  label: string;
  motion?: Motion;
  run: () => void;
  /** Se répète tant que l'appui dure : vrai, ou combien de fois encore quand cela se compte. */
  again?: number | true;
}
/** Portée d'une faucille parmi les semis, côté d'un carré d'herbe fauché, et jusqu'où un enclos engraisse la terre. */
const SWATH = 5, MOWN = 2.4, MANURE = 8;
/** Avant de recommencer, puis entre deux pièces posées ou ramassées (secondes). */
const HOLD = 0.45, PACE = 0.16;

/** Écrire toute la partie coûte : de temps en temps, à chaque geste qui compte, et dès qu'on quitte la page. */
const SAVE_EVERY = 20;

function label(button: HTMLButtonElement, key: string, text: string, many = 0): void {
  const sign = many > 1 ? `${text}×${many}` : text;
  if (button.dataset.text === sign) return;
  button.dataset.text = sign;
  button.innerHTML = `<kbd>${key}</kbd> `;
  button.append(text);
  if (many > 1) button.append(Object.assign(document.createElement('small'), { textContent: `maintenir : ×${many}` }));
}

/** Où se trouvent les ouvrages sauvegardés : aucun arbre n'y pousse. Lu avant même que l'île soit dressée. */
export const builtPlaces = (): { x: number; z: number }[] => load()?.lands[isle.id]?.camp ?? [];

/** Où l'on reprend : là où l'on s'était arrêté, ou sur la plage d'arrivée. */
export function savedPlace(): { x: number; z: number; from?: IsleId } | null {
  const s = load(), at = s?.isle === isle.id ? s.lands[isle.id]?.at : undefined;
  const dock = s?.from ? landingOf(s.lands[isle.id], s.raft.parts) : null;
  return s?.from ? { x: dock?.foot[0] ?? 0, z: dock?.foot[1] ?? shoreZ(0) - 4, from: s.from } : at && heightAt(...at) > 0.2 ? { x: at[0], z: at[1] } : null;
}

/** Relie le joueur, le sac, l'atelier et le monde. */
export class Game {
  readonly bag: Bag;
  readonly bench: Bench;
  private target: Pickup | null = null;
  private started = false;
  private faded = 0;
  private toastTimer = 0;
  private readonly eye = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly pickButton = document.getElementById('pick') as HTMLButtonElement;

  private readonly useButton = document.getElementById('use') as HTMLButtonElement;
  private readonly vitals = new Vitals();
  /** On lui a déjà dit pourquoi il court moins vite. */
  private heavy = false;
  private readonly push = new THREE.Vector2();
  private readonly player: Player;
  private readonly items: Items;
  private readonly effects: Effects;
  private readonly raft: Raft;
  private readonly animals: Animals;
  private readonly camp: Camp;
  private readonly tackle: Tackle;
  private line: Line | null = null;
  /** Bouton de geste, souris ou touche tenus : on tire sur la ligne. */
  private pull = false;
  private finger = -1;
  private series = '';
  private wait = 0;
  private grip: number | null = null;
  private reach = 0;
  /** Appui déjà servi à la pêche : le relâcher ne doit rien déclencher de plus. */
  private served = false;
  private creak = 0;
  private readonly beasts = new Bestiary();
  /** Ce qu'on a devant les yeux, et depuis quand. */
  private readonly watched = new Map<BeastId, number>();
  private glance = 0;
  /** Dernier coin pêché : il se tait un peu plus à chaque prise. */
  private readonly pool = { x: 0, z: 0, tired: 0 };
  private readonly looted = new Set<string>();
  private readonly known = new Set<DiscoveryId>();
  /** En route vers le large : plus rien à faire sur l'île. */
  private gone = false;
  /** La barre vient de renvoyer le radeau : elle ne le redit pas avant qu'il s'éloigne. */
  private turned = false;
  private readonly thrown: Throw[] = [];
  /** Où l'on se réveille : la plage, puis le dernier abri où l'on a dormi. */
  private readonly wake: THREE.Vector2;
  /** Dernier pas sur la terre ferme : c'est là qu'on reprend. */
  private readonly foot: THREE.Vector2;
  /** Les îles, telles qu'on les a laissées ; et celle d'où l'on arrive. */
  private lands: Save['lands'] = {};
  /** La carte d'ici, ce qui y est rare, et les cartes des autres îles, relues au besoin. */
  private chart = new Chart(isle.size);
  private rare: ReadonlySet<string> = new Set();
  private readonly shelf = new Map<Place, Chart>();
  /** Les bêtes sauvages : ce que la chasse et les jours en font. */
  private wild = new Wild();
  /** Premier jour ici. */
  private landed = 0;
  /** Bêtes sans enclos, menées ailleurs. */
  private drove: (Pen & { herd: Herd }) | null = null;
  private surveyIn = 0;
  private from?: IsleId;
  private torchLeft = TORCH_SECONDS;
  /** Lumière qui reste dans la lanterne, en secondes. */
  private oil = LAMP_SECONDS;
  /** Longue-vue à l'œil, et de combien l'image s'est resserrée. */
  private spying = false;
  /** À l'affût, et la part déjà prise : on se baisse, on ne tombe pas. */
  private stalking = false;
  private low = 0;
  private readonly stalkButton = document.getElementById('stalk') as HTMLButtonElement;
  private readonly formButton = document.getElementById('form') as HTMLButtonElement;
  private readonly turnButton = document.getElementById('turn') as HTMLButtonElement;
  private readonly builder: Builder;
  /** Pièce que l'on s'apprête à poser. */
  private plan: Plan | null = null;
  /** Le geste proposé est bien de la poser. */
  private laying = false;
  private zoom = 0;
  /** Marque entamée à la pelle, et coups donnés. */
  private pit = { key: '', n: 0 };
  private gainTimer = 0;
  private held: Matter | null = null;
  /** Mains vides par choix : ramasser ne les remplit plus. */
  private free = false;
  private readonly hand: Hand;
  private readonly belt = new Belt();
  private readonly beltBar: BeltBar;
  private readonly gait = new Gait();
  /** Clé de l'objet tenu à la dernière sauvegarde. */
  private recall: string | null = null;
  /** Objet dans la main, porteur de sa lueur. */
  private lit: THREE.Object3D | null = null;
  /** Ce qui doit arriver un peu plus tard. */
  private readonly soon: { left: number; run: () => void }[] = [];
  private gesture: Gesture | null = null;
  private readonly work = new Map<number, { done: number; left: number }>();
  private saveIn = SAVE_EVERY;
  /** Pièces cuites qui attendent dans le four voisin. */
  private ready = 0;
  /** Sol entamé à la houe, pas encore ouvert. */
  private tilled = { x: 0, z: 0, n: 0 };
  private readonly climate: Climate;
  private readonly sound: Sound;
  private sky = { night: false, clouds: false };
  private season: Season | null = null;
  /** Abri où l'on se tient, s'il a un toit. */
  private shelter: ShelterState | null = null;
  get sheltered(): boolean {
    return this.shelter !== null;
  }

  constructor(private readonly world: World, private readonly touch: boolean, settings: (redraw: () => void) => HTMLElement[]) {
    ({ player: this.player, items: this.items, effects: this.effects, raft: this.raft, animals: this.animals, camp: this.camp, tackle: this.tackle, climate: this.climate, sound: this.sound, hand: this.hand } = world);
    this.foot = new THREE.Vector2(world.spawn.x, world.spawn.z);
    this.wake = new THREE.Vector2(0, shoreZ(0) - 9);
    this.bag = Bag.restore(read(SAVE_KEY));
    this.builder = new Builder(world.camp, (ax, az, bx, bz, wide, top) => this.blocked(ax, az, bx, bz, wide, top));
    this.restoreState();
    if (isle.far && !this.lands[isle.id]?.met) layRelic(this.camp, this.climate.days);
    this.landed = this.lands[isle.id]?.since ?? this.climate.days;
    this.wild = new Wild(this.lands[isle.id]?.wild, this.seed, farNumber(isle.id) ?? (isle.id === 'grande' ? 0 : -1));
    for (const { species, pen } of this.animals.list) if (!pen) this.wild.here[species] = (this.wild.here[species] ?? 0) + 1;
    this.animals.plenty = (s) => this.wild.share(s, this.climate.days);
    this.wild.begin(this.climate.days);
    this.attune();
    world.settlers?.found(this.climate.days, true);
    // Réveillé dans sa maison : sur le plancher, pas dessous.
    const floor = this.camp.standAt(world.spawn.x, world.spawn.z);
    if (floor !== null) this.player.land(world.spawn.x, world.spawn.z, floor);
    world.veins.open(this.seed, load()?.lands[isle.id]?.lodes ?? []);
    this.unfold();
    this.ripen(true);
    this.bag.onChange = () => this.syncBag();
    this.beltBar = new BeltBar(this.bag, this.belt, world.thumbs, (i) => this.draw(i), () => this.letGo());
    this.bench = new Bench(this.bag, this.belt, this.known, world.thumbs, {
      settings,
      assemble: (parts, n) => this.assemble(parts, n),
      drop: (matter, all) => this.drop(matter, all ? this.bag.count(matter.key) : 1),
      eat: (matter) => this.eat(matter, portionsOf(matter)),
      strap: (matter) => {
        if (familyOf(matter) === 'vivre') {
          this.belt.pick(matter.key);
          this.provision();
        } else if (this.belt.slots.includes(matter.key)) this.belt.remove(matter.key);
        else this.belt.place(matter.key, (k) => this.isToolKey(k));
        this.beltBar.show(this.held);
      },
      hold: (matter) => {
        this.hold(matter);
        this.toggleBench(false);
      },
      release: () => {
        this.letGo();
        this.toggleBench(false);
      },
      holding: () => this.held?.key ?? null,
      stow: (matter, n, into) => this.stow(matter, n, into),
      close: () => this.toggleBench(false),
      chronicle: () => (this.known.has('pierres') && this.world.awakening ? chronicle(this.world.awakening.circle, this.climate.days) : null),
      almanac: () => almanac(this.climate.days),
      beasts: this.beasts.pages,
      pondered: this.pondered,
      diary: () => this.diary.pages(),
      era: () => ({ ...next(this.known, this.turns), name: eraName(this.era, this.seed).name, offer: this.era > this.knacks.length ? offer(this.seed, this.knacks) : [], have: this.knacks }),
      learn: (k) => this.learn(k),
      atlas: {
        sheets: () => this.sheets(),
        relief: sketch,
        pin: (x, z) => this.chart.pin(x, z),
        unpin: (x, z) => this.chart.unpin(x, z),
      },
      portray: (el, id) => (isFish(id) ? world.thumbs.paint(el, fishOf({ id })) : world.thumbs.portray(el, id, () => this.animals.portrait(id))),
    });
    this.syncBag();
    this.hold(this.bag.list().find((x) => x.matter.key === this.recall)?.matter ?? null);
    world.camera.add(this.hand.group);

    this.useButton.addEventListener('click', () => {
      if (this.served) this.served = false;
      else this.use();
    });
    // La pêche n'attend pas que le doigt se lève : on ferre à l'appui, et l'on tire tant qu'il dure.
    this.useButton.addEventListener('contextmenu', (e) => e.preventDefault());
    this.useButton.addEventListener('pointerdown', (e) => {
      this.press(e.pointerId);
      this.served = false;
      if (this.line?.phase !== 'prise' && this.line?.phase !== 'combat') return;
      this.served = true;
      this.use();
    });
    // Seul le doigt qui appuyait relâche : l'autre pouce peut marcher ou regarder.
    const ease = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || e.pointerId === this.finger) this.pull = false;
      if (e.pointerType === 'mouse' || e.pointerId === this.grip) this.grip = null;
    };
    addEventListener('pointerup', ease);
    addEventListener('pointercancel', ease);
    addEventListener('blur', () => {
      this.pull = false;
      this.grip = null;
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'KeyF') this.pull = false;
      if (e.code === 'KeyE') this.grip = null;
    });
    // Un téléphone peut fermer la page sans prévenir une fois qu'on l'a quittée.
    document.addEventListener('visibilitychange', () => document.hidden && this.started && !this.gone && this.saveState());
    addEventListener('wheel', (e) => this.started && !this.bench.open && this.cycle(Math.sign(e.deltaY)), { passive: true });
    addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !document.pointerLockElement) return;
      this.press(-1);
      this.use();
    });
    this.pickButton.addEventListener('contextmenu', (e) => e.preventDefault());
    this.pickButton.addEventListener('pointerdown', (e) => this.grasp(e.pointerId));
    this.pickButton.addEventListener('click', () => this.pick());
    for (const [id, page] of [['open-make', 'atelier'], ['open-bench', 'sac'], ['open-settings', 'reglages']] as const) document.getElementById(id)!.addEventListener('click', () => this.toggleBench(true, page));
    document.getElementById('open-book')!.addEventListener('click', () => this.toggleBench(true, 'carnet'));
    this.stalkButton.addEventListener('click', () => this.stalk());
    this.formButton.addEventListener('click', () => this.reform());
    this.turnButton.addEventListener('click', () => this.spin());
    // Toucher le monde referme le panneau.
    document.getElementById('shade')!.addEventListener('click', () => this.toggleBench(false));
    addEventListener('keydown', (e) => {
      if (!this.started || this.gone || e.repeat) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        this.toggleBench(!this.bench.open);
      } else if (e.code === 'Escape' && this.bench.open) {
        this.toggleBench(false);
      } else if (e.code === 'KeyE' && !this.bench.open) {
        this.grasp(-1);
        this.pick();
      } else if (e.code === 'KeyF' && !this.bench.open) {
        this.press(-1);
        this.use();
      } else if (e.code === 'KeyR' && !this.bench.open) {
        this.cycle(1);
      } else if (e.code === 'KeyX' && !this.bench.open && this.held) {
        this.letGo();
      } else if (e.code === 'KeyG' && !this.bench.open && this.held) {
        this.drop(this.held, 1);
      } else if (/^Digit[1-9]$/.test(e.code) && !this.bench.open) {
        // Par position : les chiffres d'un clavier AZERTY marchent sans Maj.
        if (Number(e.code[5]) <= this.belt.all.length) this.draw(Number(e.code[5]) - 1);
      } else if (e.code === 'KeyV' && !this.bench.open) {
        if (this.laying) this.reform();
        else this.stalk();
      } else if (e.code === 'KeyT' && !this.bench.open) {
        this.spin();
      } else if (/^Shift/.test(e.code) && this.stalking) {
        // Se mettre à courir, c'est renoncer.
        this.stalk();
      } else if (e.code === 'KeyN') {
        if (this.bench.open && this.bench.reading === 'carte') return this.toggleBench(false);
        this.toggleBench(true, 'carnet');
        this.bench.turnTo('carte');
      } else if (e.code === 'KeyC' || e.code === 'KeyB') {
        // D'une autre page, on y passe ; de la même, on referme.
        const page = e.code === 'KeyC' ? 'carnet' : 'atelier';
        if (this.bench.open && this.bench.at !== page) this.bench.go(page);
        else this.toggleBench(!this.bench.open, page);
      } else if (this.bench.open && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
        this.bench.turn(e.code === 'ArrowRight' ? 1 : -1);
      }
    });
    // Un clic dans la scène reprend la souris ; pendant l'atelier, il ne doit rien capturer.
    this.player.setActive(false);
    if (world.settlers) world.settlers.onWord = (w, at) => {
      // Chez les autres, leur vie ne fait pas la tienne.
      if (isle.far && w !== 'feu' && w !== 'pose' && w !== 'ailleurs') return;
      if (w === 'feu') return this.rekindle(at!);
      if (w === 'pose') {
        const far = Math.hypot(at!.x - this.eye.x, at!.z - this.eye.z);
        if (this.started && far < 40) this.sound.play('batir');
        this.saveState();
        return;
      }
      if (w !== 'vient') return this.discover(w);
      this.toast('Des pas, derrière toi. Quelqu’un marche vers le grenier, sans se cacher.');
      this.saveState();
    };
    this.raft.scrapes = (x, z, half) => this.camp.scrapes(x, z, half);
    if (world.settlers) {
      world.settlers.friends = world.folk;
      world.settlers.marks.flame = (size) => this.effects.flame(size, 0);
      world.settlers.onSee = (text, tale) => {
        if (this.started) this.toast(text);
        if (tale) this.diary.note(this.climate.days, 'gens', tale);
      };
      world.settlers.moorings = () => [this.raft.group.position, { x: this.raft.home.x, z: this.raft.home.y }];
      world.settlers.onAid = (n) => {
        const id = farId(n), land = this.lands[id];
        if (!land) return;
        this.lands[id] = { ...land, help: (land.help ?? 0) + 1 };
        this.diary.note(this.climate.days, 'gens', EASED(this.seed, n));
        this.attune();
      };
      world.settlers.mat = () => (world.arrivals.stall.goods.some(Boolean) ? world.arrivals.stall.at : null);
      world.settlers.rules.onTale = (days, what) => this.diary.note(days, 'gens', what);
    }
    const { arrivals } = world;
    arrivals.onOmen = (id) => {
      if (!this.started) return;
      if (id === 'maree') this.sound.play('reflux');
      if (id === 'chablis') for (const [i, s] of (['grincer', 'casse', 'frapper'] as const).entries()) this.later(i * 0.7, () => this.sound.play(s));
      this.toast(OMENS[id]);
      this.diary.note(this.climate.days, 'signe', TRACES[id]);
    };
    arrivals.onFlood = () => {
      this.sound.play('flot');
      this.toast(FLOOD);
    };
    arrivals.sea = world.sea;
    arrivals.onHigh = () => this.washIn();
    arrivals.onFall = (x, z) => {
      this.sound.play('meteore');
      this.later(1.9, () => this.toast(`Le sol a tremblé. Une clarté monte, ${this.bearing(x, z)}.`));
    };
    if (world.folk) world.folk.onNews = (n) => (n === 'prendre' ? this.sound.play('prendre') : this.discover(n));
    this.animals.folk = () => [...(this.world.folk?.people ?? []), ...(this.world.settlers?.guests ?? [])].filter((q) => q.group.visible).map((q) => q.at);
    this.animals.scent = (dx, dz) => scentOf(dx, dz, wind, jungle(this.eye.x, this.eye.z, heightAt(this.eye.x, this.eye.z)));
    this.animals.onSplash = (at) => {
      this.effects.particles.burst('embrun', at, 14);
      if (this.started && at.distanceTo(this.eye) < 40) this.sound.play('souffle');
    };
    this.animals.onCall = (a, what) => {
      const { position } = a.object, far = position.distanceTo(this.eye);
      if (!this.started || far > 26) return;
      if (what === 'envol') {
        this.sound.flush(1 - Math.min(0.7, far / 30));
        if (a.species === 'sarcelle') this.effects.particles.burst('embrun', position, 12);
      } else if (what === 'bele') this.sound.play(a.species === 'cerf' ? 'brame' : a.species === 'phoque' ? 'aboi' : 'bele');
      else if (what === 'plonge') {
        this.sound.play('plouf');
        this.effects.particles.burst('embrun', position, 16);
      }
      else if (what === 'grogne') {
        this.sound.play('grognement');
        this.effects.particles.burst('poussiere', position, 6);
      } else {
        // Une bourrade : on recule, on perd un peu de chaleur, jamais ce que l'on porte.
        this.sound.play('frapper');
        this.player.push(new THREE.Vector3(this.eye.x - position.x, 0, this.eye.z - position.z).normalize(), 5.5);
        this.vitals.shake(0.12);
        this.toast('Il t’a bousculé et file déjà. Un pas de côté aurait suffi.');
      }
    };
    this.animals.pens = () => (this.drove ? [...this.camp.pens, this.drove] : this.camp.pens);
    this.animals.onPenned = (pen, species) => this.penned(pen as Structure, species);
    this.camp.onBorn = (s) => {
      this.diary.note(this.climate.days, 'bati', `un petit chez les ${STOCK[s.herd!.species].many}`);
      if (Math.hypot(s.x - this.eye.x, s.z - this.eye.z) < 30) this.toast('Dans l’enclos, un petit tient déjà debout.');
      this.discover('betail');
    };
    this.camp.group.add(this.lantern);
    this.animals.onFlush = (at, ara) => {
      const far = at.distanceTo(this.eye);
      if (!this.started || far > 45) return;
      this.sound.flush(1 - Math.min(0.7, far / 30));
      if (ara) this.sound.play('cri');
    };
    this.animals.onBlow = (at, dive) => {
      this.effects.particles.burst('jet', at, dive ? 10 : 26);
      if (this.started) this.sound.play(dive ? 'plouf' : 'souffle');
    };
  }

  /** Ce que l'on voit du monde en ce moment : de quoi régler le rythme des images. */
  get sight(): Sight {
    if (this.gone && performance.now() - this.faded > 8000) return 'cache'; // l'écran de traversée est devenu opaque
    return !this.started || this.bench.covers ? 'cache' : this.bench.open ? 'menu' : 'plein';
  }

  start(): void {
    this.started = true;
    const greeted = this.landOn();
    this.player.setActive(true);
    if (isle.id === 'grande' && !this.known.has('terre')) this.discover('terre');
    else if (!greeted) this.toast(isle.far && !this.lands[isle.id]?.met ? 'Personne en vue. Rien de ce qui pousse ici n’a tout à fait le goût d’ailleurs.' : this.from ? this.quayside() ? `Tu amarres ${CRAFTS[this.raft.state.kind].the} aux planches.` : `Tu tires ${CRAFTS[this.raft.state.kind].the} au sec.` : this.known.size ? 'Tu reprends où tu en étais.' : 'Le froid gagne. Fouille la plage et les pins, puis ouvre l’atelier : deux choses dures, pour commencer.');
    this.saveState();
  }

  /** Une île lointaine : ce que l'on comprend en y posant le pied ; vrai si le carnet l'a dit. */
  private landOn(): boolean {
    const before = this.known.size;
    if (!isle.far) return false;
    this.discover('horizon');
    if (this.seen.filter(farNumber).length >= 3) this.discover('archipel');
    return this.known.size > before;
  }
  /** Îles où l'on est déjà allé, celle-ci comprise. */
  private get seen(): IsleId[] {
    return [...new Set([...(Object.keys(this.lands) as IsleId[]), isle.id])];
  }

  /** Trace de quelqu'un d'autre : on la remarque en s'approchant ; les pierres levées, elles, se lisent. */
  private heed(): void {
    const at = this.relic, { x, z } = this.player.position;
    if (!at || !isle.far || this.looted.has(`${isle.id}:vu`) || Math.hypot(at.x - x, at.z - z) > 11) return;
    this.looted.add(`${isle.id}:vu`);
    const { name, text } = RELIC_NOTES[isle.far.relic];
    this.diary.note(this.climate.days, 'signe', `${name}, sur une île où tu te croyais seul.`);
    if (this.known.has('vestige')) this.toast(text);
    else this.discover('vestige', text);
    this.saveState();
  }
  private readonly relic = isle.far && plan().relic;
  private runeStep(): { label: string; run: () => void } | null {
    const at = this.relic, key = `${isle.id}:lu`;
    if (!at || isle.far?.relic !== 'steles' || this.looted.has(key) || Math.hypot(at.x - this.eye.x, at.z - this.eye.z) > 4) return null;
    return { label: 'Suivre la gravure du doigt', run: () => {
      this.looted.add(key);
      this.hand.play('prendre');
      this.sound.play('resonance');
      // Trois idées du carnet gagnent chacune une pièce, sans qu'aucune soit nommée.
      const open = BRANCHES.flatMap((b) => b.items).filter((d) => !this.known.has(d.id) && d.after.every((a) => this.known.has(a)) && (this.pondered.get(d.id) ?? 0) < 4).slice(0, 3);
      for (const d of open) this.pondered.set(d.id, (this.pondered.get(d.id) ?? 0) + 1);
      this.toast(open.length ? 'Tes doigts connaissent ce geste avant toi. Dans le carnet, quelque chose se précise.' : 'Le trait part du rivage et ne revient pas. Ceux-là aussi cherchaient plus loin.');
      this.saveState();
    } };
  }

  /** Coffre ouvert, dont le contenu s'affiche à côté du sac. */
  private chest: Structure | null = null;

  /** Fait passer des choses du sac au coffre ouvert, ou l'inverse. */
  private stow(matter: Matter, n: number, into: boolean): void {
    const stash = this.chest?.stash;
    if (!stash) return;
    const from = into ? this.bag : stash, all = Array<Matter>(Math.max(0, Math.min(n, from.count(matter.key)))).fill(matter);
    if (into && this.chest?.matter.plan === 'grenier' && !stores(matter)) return this.toast('Le grenier garde ce qui se mange et ce qui se sème. Le reste y prendrait l’odeur.');
    if (!all.length || !from.take(all)) return;
    if (into) {
      stash.add(matter, all.length);
      if (this.chest?.matter.plan === 'atelier' && wearOf(matter).dull && this.world.settlers?.rules.has('charpentier')) this.toast('Il passera le pouce dessus dès que tu auras le dos tourné.');
    }
    else this.receive(matter, all.length);
    this.saveState();
  }

  private letGo(): void {
    this.hold(null);
    this.free = true;
  }

  toggleBench(open: boolean, page?: Page): void {
    if (open === this.bench.open) return;
    if (!open) this.chest = null;
    this.bench.toggle(open, page, this.chest?.stash ?? null, SHELVES[this.chest?.matter.plan ?? 'coffre']);
    // Depuis l'accueil, on ne vient que régler : le jeu attend toujours.
    this.player.setActive(!open && this.started);
    document.getElementById('belt')!.hidden = open;
    document.getElementById('menu')!.hidden = open;
    document.getElementById('bag')!.hidden = open;
    document.getElementById('shade')!.hidden = !open;
    this.tellNews();
    if (!this.started) return;
    if (!open) this.saveState();
    if (!open && !this.touch) document.getElementById('view')!.requestPointerLock()?.catch?.(() => {});
  }

  /** Avant le joueur : le radeau bouge, puis porte celui qui est dessus. */
  sail(dt: number, now: number): void {
    if (this.gone) {
      const p = this.raft.group.position, r = Math.hypot(p.x, p.z);
      return this.raft.update(dt, r < isle.bar * 1.8 ? this.push.set(p.x / r, p.z / r) : null, now);
    }
    const steering = this.player.aboard && this.started && !this.bench.open;
    const push = steering ? this.player.heading(this.push) : null, rowing = this.held?.plan === 'rame' && !!push && push.length() > 0.3;
    if (rowing && !this.hand.busy) this.hand.play('ramer', () => this.stroke());
    this.raft.update(dt, push, now, rowing, this.player.aboard, !this.player.aboard && !this.player.perched && !this.quayside());
    if (steering) this.cross();
  }

  /** La pelle entre dans l'eau, à droite du radeau. */
  private stroke(): void {
    const [x, z] = this.ahead(1.5, -0.75);
    this.sound.play('rame');
    this.effects.particles.burst('embrun', new THREE.Vector3(x, this.world.sea(x, z) + 0.05, z), 7);
  }

  /** Aux abords de la barre : elle s'ouvre, ou elle renvoie en laissant deviner pourquoi. */
  private cross(): void {
    const { x, z } = this.raft.group.position, r = Math.hypot(x, z);
    if (r < isle.bar - 25) this.turned = false;
    if (r < isle.bar - 10) return;
    const weight = weigh(this.bag.list()), { load: most } = this.raft.state;
    const stop = obstacle({ raft: this.raft.state, x, z, way: isle.way, weight, food: rations(this.bag.list()), clouds: this.climate.clouds });
    this.raft.open = !stop;
    if (stop && r > isle.bar && !this.turned) {
      this.turned = true;
      this.toast(stop === 'charge' ? tooHeavy(weight, most, CRAFTS[this.raft.state.kind].the) : REFUSALS[stop]);
    } else if (!stop && r > isle.bar + 12) this.leave();
  }

  /** Quitter l'île : le radeau file, l'image s'éteint. S'il y a plusieurs caps, on choisit d'abord ; puis la traversée se raconte. */
  private leave(): void {
    this.gone = true;
    this.faded = performance.now();
    this.player.setActive(false);
    this.discover('large');
    const { x, z } = this.raft.group.position, ways = routes(isle.id, sideOf(x, z), this.seen, this.seed, (id) => smoking(this.seed, id, this.lands[id]?.since, this.climate.days));
    if (ways.length === 1) return this.tell(ways[0].to);
    const signs = ways.flatMap((w) => w.sign ?? []);
    this.unroll([isle.far ? 'La barre est derrière toi. Le couchant est vide, à première vue.' : 'La barre s’ouvre de ce côté-là aussi. Le couchant est vide, à première vue.', ...signs], '', ways.map((w) => [w.toward, () => this.tell(w.to)]));
  }

  private tell(to: IsleId): void {
    const first = to === 'grande' && !this.known.has('terre'), fresh = !this.seen.includes(to), craft = CRAFTS[this.raft.state.kind];
    const known = (ids: DiscoveryId[]) => ids.filter((id) => this.known.has(id)).length, all = BRANCHES.flatMap((b) => b.items.map((d) => d.id));
    const tale = first
      ? epilogue({ days: this.climate.days, night: this.climate.night, raft: this.raft.state, pages: known(['page1', 'page2', 'page3']), cabin: known(['cabane']) > 0, found: known(all), total: all.length })
      : { lines: passage(isle.id, to, this.climate.night, craft.days, this.seed, fresh), sum: '' };
    this.unroll(tale.lines, tale.sum, [[first ? 'Suivre la fumée' : 'Poursuivre', () => this.voyage(to)]]);
  }

  /** L'écran de traversée : quelques lignes, un bouton par cap, et toujours le demi-tour. */
  private unroll(lines: string[], sum: string, ways: [string, () => void][]): void {
    const end = document.getElementById('end')!, row = document.createElement('div');
    for (const [text, run] of [...ways, ['Faire demi-tour', () => this.stay()] as [string, () => void]]) row.append(Object.assign(document.createElement('button'), { textContent: text, onclick: run }));
    end.replaceChildren(...[...lines, sum].filter(Boolean).map((l) => Object.assign(document.createElement('p'), { textContent: l, className: l === sum ? 'sum' : '' })), row);
    [...end.children].forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(i)));
    // Le cap choisi, l'écran est déjà noir : la suite n'attend pas.
    end.classList.toggle('on', !end.hidden);
    end.hidden = false;
  }

  /** Quelques jours de mer : on mange en route, puis la page recharge l'autre île. Celle-ci reste comme elle est. */
  private voyage(to: IsleId): void {
    const eaten = eatenOnTheWay(this.bag.list(), CRAFTS[this.raft.state.kind].rations);
    this.bag.take(eaten);
    for (const m of eaten) if (m.keeps) this.bag.add(m.keeps);
    keepFullscreen();
    leaveWith(JSON.stringify(crossTo(this.snapshot(), to, CRAFTS[this.raft.state.kind].days)), this.bag.serialize());
  }

  /** Demi-tour : rien n'est perdu, ni le radeau, ni le sac. */
  private stay(): void {
    document.getElementById('end')!.hidden = true;
    this.gone = this.raft.open = false;
    this.raft.goHome();
    this.alight();
    this.player.setActive(true);
    this.toast('Tu as fait demi-tour. L’île n’avait pas fini avec toi.');
    if (!this.touch) document.getElementById('view')!.requestPointerLock()?.catch?.(() => {});
  }

  update(dt: number, now: number): void {
    const { camera, sea } = this.world;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.forward);
    const free = this.started && !this.bench.open && !this.gone;
    this.target = free ? this.items.target(this.eye, this.forward) : null;
    const reach = this.target ? `Ramasser : ${this.target.matter.name}` : free ? (this.raftStep() ?? this.searchStep()?.label ?? this.runeStep()?.label ?? this.homeStep()?.label ?? this.bedStep()) : null;
    this.pickButton.hidden = !reach;
    if (reach) label(this.pickButton, 'E', reach);
    this.envision(dt);
    this.laying = false;
    this.gesture = free ? this.findGesture() : null;
    this.outline();
    this.useButton.hidden = !this.gesture;
    if (this.gesture) label(this.useButton, 'F', this.gesture.label, typeof this.gesture.again === 'number' ? this.gesture.again : 0);
    this.insist(dt);
    const taut = this.line?.phase === 'combat' ? this.line.tension : 0;
    this.useButton.classList.toggle('taut', taut > 0);
    this.useButton.classList.toggle('hot', taut > 0.8);
    this.useButton.style.setProperty('--t', Math.min(1, taut).toFixed(2));

    for (let i = this.soon.length - 1; i >= 0; i--) if ((this.soon[i].left -= dt) <= 0) this.soon.splice(i, 1)[0].run();
    if (!this.player.aboard && !this.player.perched) {
      this.camp.block(this.player.position, this.player.feet);
      this.world.folk?.block(this.player.position);
      this.world.settlers?.block(this.player.position);
    }
    this.world.veins.update(dt, this.climate.days, this.eye);
    this.world.arrivals.update(dt, now, this.climate.days, this.eye, this.forward);
    this.animals.lure = this.world.arrivals.shoal;
    this.animals.bait = !!this.held && tempts(this.held) && !this.player.running;
    this.camp.update(dt, this.chest, this.climate.days);
    this.herdOn(dt);
    this.creep(dt);
    this.focus(dt);
    this.watch(dt);
    this.walk(dt, now);
    this.hand.update(dt, now, this.gait, this.forward);
    settleTrees(dt);

    if (this.started && !this.gone) {
      this.live(dt);
      this.weather(dt);
      this.listen();
    }
    if (this.started && !this.gone) this.mapOut(dt);
    this.fly(dt, now);
    this.scatter(dt);
    this.fish(dt, now, free);
    this.animals.update(dt, now, this.eye, this.player.running, !this.climate.night && this.climate.rain < 0.3, this.climate.days);
    const visitor = { eye: this.eye, forward: this.forward, running: this.player.running, night: this.climate.night, rain: this.climate.rain, wild: this.animals.about };
    this.world.folk?.update(dt, visitor, this.climate.days);
    this.world.awakening?.update(dt, this.climate.days, this.eye, this.held);
    if (this.started) this.world.settlers?.update(dt, { ...visitor, night: this.sky.night || visitor.night }, this.climate.days, this.world.folk?.meeting.stage === 'amitie');
    this.items.update(dt, this.eye, this.target, now, sea);
    this.effects.update(dt, now, this.eye, (x, z) => this.wear(x, z));
  }

  private later(seconds: number, run: () => void): void {
    this.soon.push({ left: seconds, run });
  }

  /** Pas, balancement de la tête, et traces dans l'herbe, l'eau ou le sable. */
  private walk(dt: number, now: number): void {
    const p = this.player.position, { aboard, perched, running } = this.player, { gait } = this;
    const board = aboard || perched ? null : this.camp.floorAt(p.x, p.z, this.player.feet, 0.3), floor = board ?? this.items.groundAt(p.x, p.z), standing = !aboard && this.eye.y - floor - gait.bob < 2.1;
    const falling = gait.dip, step = gait.update(dt, p.x, p.z, this.player.body.playerVelocity.y, standing, running);
    walker.value.set(p.x, floor, p.z);
    let roll = gait.sway * 0.0035;
    if (aboard) {
      // Le radeau penche, l'horizon avec lui.
      const tilt = this.raft.group.rotation, flat = Math.hypot(this.forward.x, this.forward.z) || 1;
      const c = Math.cos(tilt.y), s = Math.sin(tilt.y), { x, z } = this.forward;
      roll = (-(tilt.z * (z * c + x * s) + tilt.x * (x * c - z * s)) / flat) * 0.7;
    }
    const calm = STEADY ? 0 : 1;
    this.player.nod(gait.bob * calm - 0.4 * this.low * this.low * (3 - 2 * this.low), gait.sway * 0.009 * calm, roll * calm + this.effects.shake);
    if (!this.started || !standing) return;

    const h = heightAt(p.x, p.z);
    if (!perched && h > 0.3 && (board !== null || floor < h + 0.1)) this.foot.set(p.x, p.z);
    const sea = seaAt(p.x, p.z), wet = !perched && board === null && h < sea - 0.05 && floor < h + 0.1;
    const planks = board !== null || (!aboard && this.camp.deckAt(p.x, p.z) !== null && floor > h + 0.1);
    const ground: Ground = perched || planks ? 'bois' : wet ? 'eau' : floor > h + 0.1 || slopeAt(p.x, p.z) > 0.7 ? 'roche' : h > 2.6 ? 'herbe' : 'sable';
    const landed = gait.dip < -0.03 && falling >= -0.03;
    if (!step && !landed) return;
    this.sound.step(ground, running || landed);
    const foot = new THREE.Vector3(p.x, wet ? sea + 0.05 : floor + 0.04, p.z).addScaledVector(this.forward, 0.25);
    if (ground === 'sable' && h > sea + 0.12 && this.climate.rain < 0.3) this.effects.tracks.press(p.x, p.z, Math.atan2(this.forward.x, this.forward.z), now);
    if (wet) this.effects.particles.burst('embrun', foot, running || landed ? 12 : 5);
    else if (ground === 'sable' && (running || landed) && this.climate.soaked < 0.4) this.effects.particles.burst('sable', foot, landed ? 10 : 5);
    else if ((ground === 'herbe' || ground === 'roche') && (running || landed) && this.climate.soaked < 0.2) this.effects.particles.burst('poussiere', foot, landed ? 8 : 3);
  }

  /** Un feu à découvert se consume bien plus vite sous la pluie ; un toit proche l'en protège. */
  private wear(x: number, z: number): number {
    return this.camp.roofOver(x, z, ROOF_FIRE) || (this.camp.hearthNear(x, z, 0.4)?.matter.plan ?? 'foyer') !== 'foyer' ? 1 : 1 + 3 * this.climate.rain;
  }

  /** Fait passer le temps, et prévient sobrement quand le ciel tourne. */
  private weather(dt: number): void {
    const c = this.climate;
    c.update(dt);
    const p = this.player.position;
    this.shelter = this.player.aboard ? null : this.camp.roofOver(p.x, p.z, ROOF, this.player.feet);
    const dusk = c.sun[1] < 0.12 && c.days % 1 > 0.5, clouds = c.clouds > 0.3;
    if (dusk && !this.sky.night) this.toast('Le jour baisse. La nuit sera froide.');
    else if (clouds && !this.sky.clouds) this.toast('Le vent tourne. Ça sent la pluie.');
    this.sky = { night: dusk, clouds };
    this.lampsOn(c.sun[1]);
    this.items.vigour = vigour(c.days);
    const season = seasonOf(c.days);
    if (season !== (this.season ??= season)) {
      this.later(6, () => this.toast(TURNS[season]));
      this.diary.note(c.days, 'saison', TURNS[season]);
    }
    if (wakes(c.days, this.morning)) this.dawn();
    this.season = season;
  }

  /** Au matin : une idée qui revient, et parfois un présent sur la pierre plate. */
  private dawn(): void {
    this.morning = Math.floor(this.climate.days);
    this.attune();
    const wild = this.wild.news(this.climate.days);
    if (wild) this.diary.note(this.climate.days, 'signe', wild);
    if (this.lookout()) return;
    if (wild) return this.later(5, () => this.toast(wild));
    const gift = Math.random() < 0.6 ? this.world.folk?.leavePresent() : null;
    if (gift) {
      this.diary.note(this.climate.days, 'present', gift.name);
      return this.later(5, () => this.toast('Cette nuit, on a posé quelque chose sur la pierre plate, près de leur feu.'));
    }
    const idea = this.bench.thought();
    if (idea) this.later(5, () => !this.bench.open && this.toast(`Au réveil, une idée te revient. ${idea}`));
  }

  /** Une fumée neuve à l'horizon : quelqu'un vit sur une île que l'on croyait vide. Dite une fois pour chacune. */
  private lookout(): boolean {
    const { days } = this.climate, id = (Object.keys(this.lands) as Place[]).find((p) => p !== isle.id && !this.looted.has(`${p}:fumee`) && smoking(this.seed, p, this.lands[p]?.since, days));
    if (!id) return false;
    const text = SMOKE(farOf(this.seed, farNumber(id)!).name);
    this.looted.add(`${id}:fumee`);
    this.diary.note(days, 'signe', text);
    this.later(4, () => this.toast(text));
    return true;
  }

  /** Pour qui revient : où l'on en était, et ce qui attend. Vide pour une partie qui commence. */
  recap(): string {
    if (!this.known.size && !this.diary.leaves.length) return '';
    const { days } = this.climate, { built } = this.camp, waiting: string[] = [], ripe = built.filter((s) => s.crop && !s.theirs && this.camp.ripe(s, days) >= 1).length;
    if (built.some((s) => s.matter.plan === 'four' && this.camp.baked(s, days).length)) waiting.push('Au four, une fournée est faite.');
    if (built.some((s) => s.matter.plan === 'fumoir' && this.camp.baked(s, days).length)) waiting.push('Au fumoir, c’est prêt.');
    if (built.some((s) => s.matter.plan === 'nasse' && this.camp.caught(s, days) > 0)) waiting.push('Dans la nasse, quelque chose bouge.');
    const laid = this.camp.pens.reduce((n, s) => n + (s.herd && !s.theirs ? given(s.herd, days) : 0), 0);
    if (laid) waiting.push('Dans l’enclos, on t’attend.');
    else if (this.camp.pens.some((s) => s.herd && !s.theirs && hungry(s.herd, days))) waiting.push('L’auge de l’enclos est vide.');
    if (ripe) waiting.push(ripe > 1 ? `${ripe} parcelles sont mûres.` : 'Une parcelle est mûre.');
    const n = this.bench.ready;
    if (n) waiting.push(n > 1 ? `Pour ${n} idées du carnet, tu as déjà de quoi essayer.` : 'Pour une idée du carnet, tu as déjà de quoi essayer.');
    if (this.era > this.knacks.length) waiting.push('Tes mains ont appris quelque chose : le carnet attend que tu choisisses.');
    return this.diary.recap(days, waiting, eraName(this.era, this.seed).name);
  }

  /** Force d'un don de l'île, de 0 à 1 ; nulle là où rien ne s'éveille. */
  private gift(k: Property): number {
    return this.world.awakening?.circle.force(k) ?? 0;
  }

  /** Règle le paysage sonore d'après le lieu, et fait entendre les pas. */
  private listen(): void {
    const p = this.player.position, { climate, sound } = this;
    const h = heightAt(p.x, p.z);
    const side = (x: number, z: number) => {
      const d = Math.hypot(x, z) * Math.hypot(this.forward.x, this.forward.z) || 1;
      return (this.forward.x * z - this.forward.z * x) / d;
    };
    const fire = this.effects.fireNear(p, 14), at = fire?.mesh.position;
    sound.update({
      // Le feuillage étouffe le ressac.
      sea: (1 - 0.45 * jungle(p.x, p.z, h)) * (1 - (0.45 * ebb.value) / EBB) / (1 + Math.max(0, h - 0.6) * 0.3),
      seaPan: side(p.x, p.z),
      wind: 0.35 + Math.min(0.35, Math.max(0, h) * 0.03) + 0.6 * climate.clouds,
      gust: wind.gust(p.x, p.z) * Math.min(1.2, wind.force),
      rain: climate.rain * (this.sheltered ? 0.6 : 1),
      fire: at ? 1 / (1 + (Math.hypot(at.x - p.x, at.z - p.z) / 2.2) ** 2) : 0,
      firePan: at ? side(at.x - p.x, at.z - p.z) : 0,
      night: climate.night,
      stir: 0.12 + 0.88 * ASTIR.lezard(climate.days),
      jungle: jungle(p.x, p.z, h),
    });
  }

  /** Froid, faim, et ce qu'on en voit. */
  private live(dt: number): void {
    const p = this.player.position;
    const boots = this.owns('bottes'), depth = this.player.depth * (boots ? 0.25 : 1);
    const v = this.vitals;
    const torch = this.held?.plan === 'torche', lamp = this.burn(dt);
    const exposure = (this.climate.chill - (boots ? 0.85 * frost(this.climate.days) : 0)) * (1 - 0.35 * this.gift('inflammabilite')) * (this.shelter?.exposure ?? 1) * (this.owns('manteau') ? 0.45 : 1) * (torch ? 0.5 : lamp ? 0.7 : 1) / (1 + 0.25 * this.skill('froid'));
    const fainted = v.update(dt, { depth, exposure, nearFire: !!this.effects.fireNear(p, FIRE_REACH), rain: this.sheltered ? 0 : this.climate.rain });
    if (torch && (this.torchLeft -= (dt / stamina(this.held!)) * (this.sheltered ? 1 : 1 + 2 * this.climate.rain)) <= 0) {
      this.torchLeft = TORCH_SECONDS;
      this.spend(this.held!);
      this.toast('La torche s’éteint, consumée.');
    }
    this.player.vigour = v.vigour;
    // Courir moins vite sans savoir pourquoi passerait pour une panne.
    if (this.player.running && v.vigour < 0.8 && !this.heavy) {
      this.heavy = true;
      this.toast(v.warmth < 0.2 ? 'Le froid te raidit : tu cours moins vite. Un feu te rendrait tes jambes.' : v.water < v.food ? 'La gorge sèche, tu cours moins vite. Cherche de l’eau douce.' : 'Le ventre vide, tu cours moins vite.');
    } else if (v.vigour === 1) this.heavy = false;
    for (const [id, value] of [['warmth', v.warmth], ['food', v.food], ['water', v.water]] as const) {
      const el = document.getElementById(id)!;
      el.classList.toggle('low', value < 0.25);
      (el.lastElementChild as HTMLElement).style.setProperty('--v', value.toFixed(2));
    }
    document.getElementById('cold')!.style.opacity = String(Math.max(0, 1 - v.warmth / 0.35).toFixed(2));
    if (fainted) {
      replay('faint');
      this.diary.note(this.climate.days, 'froid');
      this.climate.rest();
      // Laissé quelque part, il y reste ; seul celui qu'on montait revient d'où l'on était parti.
      if (this.player.aboard || this.player.perched) this.raft.goHome();
      this.player.land(this.wake.x, this.wake.y, this.camp.standAt(this.wake.x, this.wake.y) ?? undefined);
      this.toast('Le froid t’a pris. Tu reprends conscience, transi.');
    }
    if (WRECKED && this.player.aboard && Math.hypot(p.x - WRECK.x, p.z - WRECK.z) < 27) this.discover('epave');
    this.heed();
    if (isle.id === 'grande') for (const s of SIGHTS) if (Math.hypot(p.x - s.x, p.z - s.z) < s.radius) this.discover(s.id);
    if (seaAt(p.x, p.z) < -0.4 && heightAt(p.x, p.z) < -0.15 && depth < 0.05) this.discover('maree');
    // On entend la voûte craquer quand la fournée est faite.
    const four = this.camp.near('four', this.eye, 14), done = four ? this.camp.baked(four, this.climate.days).length : 0;
    if (done > this.ready) {
      this.sound.play('defourner');
      this.toast('La voûte craque et retombe : la fournée est faite.');
    }
    this.ready = done;
    if ((this.saveIn -= dt) <= 0) this.saveState();
  }

  /** La lanterne se vide quand on la tient, et reprend de la poix dans le sac. Vrai si elle éclaire. */
  private burn(dt: number): boolean {
    if (this.held?.plan !== 'fanal') return false;
    const was = this.oil > 0;
    if ((this.oil = Math.max(0, this.oil - dt)) > 0) return true;
    const pitch = this.bag.list().map((s) => s.matter).find((m) => !m.plan && fits('poix', m, usesOf(m)));
    if (pitch && this.spend(pitch)) {
      this.oil = LAMP_SECONDS;
      this.announce(`− 1 ${pitch.name}`);
    } else if (was) this.toast('La lanterne s’éteint. Il lui faut de la poix.');
    if (was !== this.oil > 0) this.kindle();
    return this.oil > 0;
  }

  /** Allume ou éteint la lanterne tenue, selon ce qui lui reste. */
  private kindle(): void {
    if (this.lamp) this.effects.unglow(this.lamp);
    lampLit.value = this.oil > 0 ? 1 : 0;
    if (this.lamp && this.oil > 0) this.effects.glow(this.lamp, 0xffa24e, 5, Infinity, 0.06);
  }
  private lamp: THREE.Object3D | null = null;

  /** L'image se resserre dans la longue-vue, et le regard ralentit d'autant. */
  private narrow = 0;
  /** Une arme montée en main : ce qui mord, et que l'on a fabriqué. */
  private get armed(): boolean {
    const m = this.held;
    return !!m?.plan && familyOf(m) !== 'camp' && Math.max(usesOf(m).trancher, usesOf(m).frapper * 0.6) > ABLE;
  }
  private get lurking(): boolean {
    return canStalk({ armed: this.armed, busy: !this.started || this.gone || this.bench.open || this.spying || !!this.line || this.player.aboard || this.player.perched, depth: this.player.depth });
  }

  /** Se met à l'affût, ou se relève. On dit alors ce qui remue le plus près, et ce que fait le vent. */
  private stalk(): void {
    if (this.stalking) return void (this.stalking = false);
    if (!this.lurking) {
      if (!this.armed) this.toast('Il te faudrait une arme en main.');
      return;
    }
    this.stalking = true;
    this.sound.flush(0.15);
    const a = this.animals.quarry(this.eye, 40);
    if (!a) return this.toast('Rien ne remue par ici.');
    const { x, z } = a.object.position, name = this.beasts.pages.has(a.species) ? a.kind.name : 'quelque chose remue';
    this.toast(`${name[0].toUpperCase()}${name.slice(1)}, ${this.bearing(x, z)}.${windWord(this.animals.scent(x - this.eye.x, z - this.eye.z))}`);
  }

  private creep(dt: number): void {
    if (this.stalking && !this.lurking) this.stalking = false;
    this.stalkButton.hidden = this.laying || (!this.stalking && !this.lurking);
    if (this.stalkButton.ariaPressed !== String(this.stalking)) this.stalkButton.ariaPressed = String(this.stalking);
    const to = this.stalking ? 1 : 0;
    this.low = to > this.low ? Math.min(1, this.low + dt * 2.6) : Math.max(0, this.low - dt * 3.2);
    this.player.creep = this.stalking ? CREEP : 1;
    const v = this.player.body.playerVelocity;
    this.animals.hush = quiet(this.stalking, Math.hypot(v.x, v.z)) / (1 + 0.35 * this.skill('furtif'));
    sense.value = this.low * 0.5;
    document.getElementById('hush')!.style.opacity = this.low.toFixed(2);
    const a = this.stalking ? this.animals.quarry(this.eye, 26, this.forward) : null;
    document.getElementById('reticle')!.classList.toggle('wary', !!a && (a.alert > 0.35 || a.state === 'fuite'));
  }

  private focus(dt: number): void {
    if (this.spying && (this.held?.plan !== 'longuevue' || this.bench.open || this.player.running || this.gone)) this.spying = false;
    const to = this.spying ? 1 : 0;
    if (this.zoom === to && this.narrow === this.low) return;
    this.narrow = this.low;
    this.zoom = to > this.zoom ? Math.min(1, this.zoom + dt * 3) : Math.max(0, this.zoom - dt * 4);
    const { camera } = this.world, k = this.zoom * this.zoom * (3 - 2 * this.zoom);
    camera.fov = WIDE * (NARROW / WIDE) ** k * (1 - 0.13 * this.low * (1 - k));
    camera.updateProjectionMatrix();
    this.player.body.setMouseSensitivity(4 * (camera.fov / WIDE));
    this.hand.group.visible = this.zoom < 0.35;
    document.getElementById('spy')!.style.opacity = String(Math.max(0, k * 1.6 - 0.6).toFixed(2));
  }

  /** Reprend la carte de cette île ; à défaut, on se souvient au moins des abords de ce qu'on y a bâti. */
  private unfold(): void {
    this.chart = new Chart(isle.size, this.lands[isle.id]?.chart);
    this.rare = rarities(this.items.pickups.filter((p) => p.natural && !p.afloat).map((p) => ({ key: p.native ? p.matter.key : p.matter.key.split('~')[0], native: p.native })));
    if (!this.chart.blank) return;
    for (const s of [...this.camp.built, ...(this.lands[isle.id] ? [{ x: this.wake.x, z: this.wake.y }] : [])]) this.chart.look(s.x, s.z, 26);
    for (const l of this.world.veins.save()) if (l?.taken) this.chart.note(`filon:${l.n}`, l.x, l.z);
  }
  /** Marcher dresse la carte : ce que l'on voit d'ici, et ce que l'on trouve en chemin. */
  private mapOut(dt: number): void {
    if ((this.surveyIn -= dt) > 0) return;
    this.surveyIn = 0.3;
    const { chart, eye } = this, h = heightAt(eye.x, eye.z), near = (x: number, z: number, r: number) => Math.hypot(eye.x - x, eye.z - z) < r;
    chart.look(eye.x, eye.z, outlook(eye.y - 1.7, jungle(eye.x, eye.z, h)));
    // La longue-vue dévoile l'endroit que l'on vise.
    if (this.spying && this.zoom > 0.8) for (let d = 20; d < 170; d += 4) {
      const x = eye.x + this.forward.x * d, z = eye.z + this.forward.z * d;
      if (heightAt(x, z) < eye.y + this.forward.y * d) continue;
      if (heightAt(x, z) > 0) chart.look(x, z, 15);
      break;
    }
    const lodes = this.world.veins.save();
    chart.prune(lodes);
    for (const l of lodes) if (l && near(l.x, l.z, 11) && chart.note(`filon:${l.n}`, l.x, l.z)) this.later(1.5, () => this.toast(this.touch ? 'Une veine dans la roche. Tu la notes sur ta carte, dans le carnet.' : 'Une veine dans la roche. Tu la notes sur ta carte (N).'));
    const well = springAt();
    if (well && near(...well, 9)) chart.note('lieu:source', ...well);
    if (WRECKED && near(WRECK.x, WRECK.z, 60)) chart.note('lieu:epave', WRECK.x, WRECK.z);
    if (isle.id === 'grande') for (const s of SIGHTS) if (near(s.x, s.z, s.radius + 4)) chart.note(`lieu:${s.id}`, s.x, s.z);
    if (isle.far && near(plan().relic.x, plan().relic.z, 16)) chart.note('lieu:vestige', plan().relic.x, plan().relic.z);
  }
  /** Les cartes à montrer : celle d'ici d'abord, puis celles des îles d'où l'on vient. */
  private sheets(): Sheet[] {
    const here = this.snapshot().lands[isle.id]!, { parts } = this.raft, home = this.raft.berth(false);
    // La carte s'arrête un peu au large : au-delà, il n'y a que de l'eau.
    const wide = (id: Place) => (id === 'epave' ? 0.88 : 0.7), others = (Object.keys(this.lands) as Place[]).filter((id) => id !== isle.id).map((id): Sheet => {
      const land = this.lands[id]!, { size, name } = isleOf(id, this.seed);
      let chart = this.shelf.get(id);
      if (!chart) {
        this.shelf.set(id, (chart = new Chart(size, land.chart)));
        if (chart.blank) for (const s of [...land.camp, ...(land.wake ? [{ x: land.wake[0], z: land.wake[1] }] : [])]) chart.look(s.x, s.z, 26);
      }
      return { id, name, size, view: size * wide(id), seed: this.seed, chart, signs: signsOf(id, this.seed, land, chart.notes) };
    });
    return [{
      id: isle.id, name: isle.name, size: isle.size, view: isle.size * wide(isle.id), seed: this.seed, chart: this.chart, signs: signsOf(isle.id, this.seed, here, this.chart.notes, parts.length ? { x: home.x, z: home.z } : null),
      here: { x: this.eye.x, z: this.eye.z, yaw: Math.atan2(this.forward.x, this.forward.z) },
    }, ...others];
  }

  /** De quel côté se trouve un point, dit comme on le dirait. */
  private bearing(x: number, z: number): string {
    const dx = x - this.eye.x, dz = z - this.eye.z, front = this.forward.x * dx + this.forward.z * dz, right = this.forward.x * dz - this.forward.z * dx;
    return Math.abs(front) > Math.abs(right) ? (front > 0 ? 'droit devant toi' : 'derrière toi') : right > 0 ? 'sur ta droite' : 'sur ta gauche';
  }

  /** La mer remonte : ce qu'on avait laissé sur les fonds découverts revient au bord. */
  private washIn(): void {
    for (const p of [...this.items.pickups]) {
      if (p.natural || p.tag || p.afloat || heightAt(p.home.x, p.home.z) > -0.55) continue;
      this.items.collect(p);
      this.items.drop(p.matter, ...this.ashore(p.home.x, p.home.z));
    }
  }

  /** Met au sac ce qu'une épave ou le sable gardait. */
  private haul(found: Haul): void {
    for (const [id, n] of found) this.receive(BASES[id], n);
    this.announce(found.map(([id, n]) => `+ ${n} ${BASES[id].name}`).join('   '));
    this.saveState();
  }

  /** Embarquer, débarquer, monter à l'épave ou en redescendre, si c'est possible ici. */
  private raftStep(): string | null {
    const r = this.raft, at = r.group.position, { foot, top } = LADDER;
    if (this.player.perched) return Math.hypot(top.x - this.eye.x, top.z - this.eye.z) < 1.9 ? `Regagner ${CRAFTS[r.state.kind].the}` : null;
    if (WRECKED && this.player.aboard && Math.hypot(foot.x - at.x, foot.z - at.z) < 6.5) return 'Monter à bord';
    if (this.player.aboard) return r.depth < 1 || this.quayside() ? 'Débarquer' : null;
    return r.state.ready && Math.hypot(at.x - this.eye.x, at.z - this.eye.z) < (r.state.kind === 'radeau' ? 3 : 3.8) ? 'Embarquer' : null;
  }

  /** Les planches où poser le pied depuis le bateau, s'il est à couple. */
  private quayside(): [number, number] | null {
    const { x, z } = this.raft.group.position;
    return this.camp.alongside(x, z, this.raft.waterline[0] + 1.1);
  }

  /** Ce qui reste à fouiller devant soi, à bord de l'épave. */
  private searchStep(): { id: SpotId; label: string } | null {
    if (!this.player.perched) return null;
    const flat = Math.hypot(this.forward.x, this.forward.z) || 1;
    for (const s of SPOTS) {
      const x = s.at.x - this.eye.x, z = s.at.z - this.eye.z, d = Math.hypot(x, z);
      if (this.looted.has(s.id) || d > 2.2 || (x * this.forward.x + z * this.forward.z) / (d * flat) < 0.55) continue;
      return { id: s.id, label: `${s.verb ?? 'Fouiller'} ${s.name}` };
    }
    return null;
  }

  private search(id: SpotId): void {
    const { items, page } = LOOT[id];
    this.looted.add(id);
    this.sound.play('fouiller');
    this.hand.play('poser');
    for (const [base, n] of items) this.receive(BASES[base], n);
    this.announce(items.map(([base, n]) => `+ ${n} ${BASES[base].name}`).join('   '));
    if (page) this.discover(page);
    this.saveState();
  }

  /** Suit la ligne : ce qui mord, ce qui s'échappe, et quand il faut la rentrer. */
  private fish(dt: number, now: number, free: boolean): void {
    this.pool.tired = Math.max(0, this.pool.tired - dt / 70);
    if (this.line) {
      const { x, z } = this.tackle.at, away = Math.hypot(x - this.eye.x, z - this.eye.z);
      if (!free || this.held?.plan !== 'canne' || (this.line.phase !== 'combat' && (away > 14 || away < 1.5))) this.reel();
      else if (this.line.phase === 'combat') this.line.out = away;
    }
    const { line } = this, event = line?.update(dt, this.pull);
    if (line?.phase === 'combat') this.battle(dt, line, event ?? null);
    else if (event === 'touche') this.sound.play('fremit');
    else if (event === 'prise') {
      this.sound.play('plouf');
      this.splash(10);
      navigator.vibrate?.(60);
    } else if (event === 'echappe') this.toast('Trop tard : il a recraché l’hameçon.');
    this.hand.strain = this.line?.phase === 'combat' ? this.line.tension : 0;
    const rod = this.held?.plan === 'canne' ? this.hand.palm.children[0] ?? null : null;
    this.tackle.update(dt, now, this.line, rod, this.eye, this.world.sea);
  }

  private splash(n: number): void {
    const { at } = this.tackle;
    this.effects.particles.burst('embrun', at.clone().setY(this.world.sea(at.x, at.z) + 0.06), n);
  }

  /** Le poisson au bout du fil : tirer quand il se repose, laisser filer quand il fuit. */
  private battle(dt: number, line: Line, event: ReturnType<Line['update']>): void {
    if (event === 'fuite') {
      this.sound.play('filer');
      this.splash(8);
      navigator.vibrate?.(35);
    } else if (event === 'epuise') this.announce('Il ne se débat plus');
    else if (event === 'casse') {
      this.sound.play('casse');
      this.lose(line, 'Le fil a cassé. Quand il fuit, il faut le laisser courir.');
      return;
    } else if (event === 'decroche') {
      this.lose(line, line.hooked < 0.6 ? 'Décroché : l’hameçon tenait à peine. Il fallait ferrer au milieu de la plongée.' : 'Décroché : le fil était trop mou. Dès qu’il se repose, tire.');
      return;
    }
    // Le bois craque quand le fil est à bout.
    if ((this.creak -= dt) <= 0 && line.tension > 0.72) {
      this.creak = 0.5 - 0.32 * Math.min(1, line.tension);
      this.sound.play('grincer');
    }
    if (line.out < 6 && Math.random() < dt * (line.running ? 7 : 2) * (0.3 + line.breath)) this.splash(5);
    const home = !this.tackle.follow(dt, line, this.eye, (x, z) => (this.items.groundAt(x, z) > heightAt(x, z) + 0.1 && this.items.groundAt(x, z) > seaAt(x, z) ? 0 : seaAt(x, z) - heightAt(x, z)));
    if (home || line.out < 2.2) this.landFish(line);
  }

  private lose(line: Line, why: string): void {
    // S'il est passé assez près, on a eu le temps de le reconnaître.
    if (line.out < 6) this.beasts.see(line.id);
    this.reel();
    this.toast(why);
  }

  private landFish(line: Line): void {
    const m = fishOf(line), { x, z } = this.tackle.at, banc = this.inShoal(x, z), first = !this.beasts.pages.get(line.id)?.n, best = this.beasts.take(line.id, line.kg);
    this.pool.tired++;
    this.sound.play('eau');
    this.splash(18);
    this.reel();
    this.tackle.land(line);
    this.receive(m);
    this.announce(`+ ${m.name}, ${weight(line.kg)}${best ? '. Ta plus belle prise' : first ? '. Une page de plus au bestiaire' : ''}`);
    this.discover('peche');
    if (banc) this.discover('banc');
    if (first || best) this.diary.note(this.climate.days, 'prise', `${m.name}, ${weight(line.kg)}`);
    this.saveState();
  }

  /** Regarde ce qui vit alentour : une seconde suffit pour reconnaître une bête. */
  private watch(dt: number): void {
    if ((this.glance -= dt) > 0 || !this.started || this.bench.open) return;
    this.glance = 0.25;
    const far = this.spying && this.zoom > 0.8, seen: BeastId[] = this.animals.sighted(this.eye, this.forward, far), fly = this.world.swarms.about(this.eye);
    if (fly) seen.push(fly);
    for (const id of this.watched.keys()) if (!seen.includes(id)) this.watched.delete(id);
    for (const id of seen) {
      if (this.beasts.pages.has(id)) continue;
      const n = (this.watched.get(id) ?? 0) + 1;
      this.watched.set(id, n);
      if (n < 5) continue;
      this.beasts.see(id);
      this.diary.note(this.climate.days, 'vu', BEASTS.get(id)!.name);
      this.announce(`Au bestiaire : ${BEASTS.get(id)!.name}`);
      this.saveState();
      return;
    }
  }

  private reel(): void {
    this.line = null;
    this.tackle.hide();
  }

  /** Eau assez profonde devant soi pour y poser un bouchon. */
  private waterAhead(): [number, number] | null {
    for (const d of CASTS) {
      const [x, z] = this.ahead(d);
      if (this.items.groundAt(x, z) < seaAt(x, z) - FLOAT_DEPTH) return [x, z];
    }
    return null;
  }

  private castLine(x: number, z: number): void {
    const pool = this.pool, c = this.climate;
    if (Math.hypot(pool.x - x, pool.z - z) > 12) Object.assign(pool, { x, z, tired: 0 });
    // Au milieu du banc, le bouchon n'a pas le temps de se poser.
    const rush = this.inShoal(x, z) ? 5 : 1;
    const id = speciesAt(this.spotAt(x, z), Math.random());
    this.line = new Line(rush * abundance({ depth: seaAt(x, z) - heightAt(x, z), sun: c.sun[1], rain: c.rain, tired: rush > 1 ? 0 : pool.tired, shoals: shoals(c.days) }) * (1 + 0.7 * this.gift('souplesse')), id, weighFish(id, Math.random()), Math.min(1, (this.held?.props.souplesse ?? 0.4) + 0.22 * this.skill('ligne') + 0.35 * (might(this.held!) - 1)));
    this.tackle.cast(x, z);
    this.sound.play('lancer');
  }

  /** Ce qu'est l'eau en un point, à cet instant : de là dépend ce qui y mord. */
  private spotAt(x: number, z: number): Spot {
    const c = this.climate, still = calm(x, z), fresh = freshAt(x, z), mangrove = mangroveAt(x, z);
    return {
      depth: seaAt(x, z) - heightAt(x, z), sun: c.sun[1], dark: c.night ? 1 : gloom(c.days), rain: c.rain, calm: still,
      fresh: fresh ? 1 - mangrove : 0, mangrove, lagoon: isle.id !== 'epave' && !fresh ? still * cleanAt(x, z) * (1 - mangrove) : 0, shoal: this.inShoal(x, z) ? 1 : 0, year: yearAt(c.days),
    };
  }

  private inShoal(x: number, z: number): boolean {
    const s = this.world.arrivals.shoal;
    return !!s && s.strong > 0.3 && Math.hypot(s.x - x, s.z - z) < SHOAL;
  }

  private strike(): void {
    const line = this.line!, { at } = this.tackle, result = line.strike(Math.hypot(at.x - this.eye.x, at.z - this.eye.z));
    if (result === 'ferre') {
      this.sound.play('filer');
      this.splash(14);
      this.tackle.hook(line);
      if (!this.known.has('peche')) this.toast('Ferré ! Tiens appuyé pour le ramener ; relâche quand il fuit, ou le fil casse.');
      return;
    }
    this.reel();
    if (result === 'effarouche') this.toast('Trop tôt. Ce n’était qu’une touche : attends que le bouchon s’enfonce.');
  }

  /** Coffre, porte, épave échouée : ce qui s'ouvre ou se vide devant soi. */
  private homeStep(): { label: string; run: () => void } | null {
    if (this.player.aboard || this.player.perched) return null;
    const wreck = this.world.arrivals.facing(this.eye, this.forward);
    if (wreck) return { label: WRECKAGE[wreck.what], run: () => {
      this.sound.play('fouiller');
      if (!this.hand.busy) this.hand.play('prendre');
      this.world.arrivals.empty(wreck.what);
      this.haul(washedUp(wreck.from, wreck.what));
      this.discover('echouage');
    } };
    const chest = this.camp.chestNear(this.eye, 2.3, this.forward);
    const shelf = { coffre: 'le coffre', grenier: 'le grenier', atelier: 'l’établi' }[chest?.matter.plan as 'coffre'];
    if (chest) return { label: chest.matter.plan === 'atelier' ? 'Voir l’établi' : `Ouvrir ${shelf}`, run: () => {
      this.chest = chest;
      this.sound.play('fouiller');
      this.toggleBench(true, 'coffre');
    } };
    const trap = this.camp.trapNear(this.eye, 2.4, this.forward), caught = trap ? this.camp.caught(trap, this.climate.days) : 0;
    if (trap && caught) return { label: `Relever la nasse (${caught})`, run: () => this.lift(trap, caught) };
    const { days } = this.climate;
    for (const plan of ['four', 'fumoir'] as const) {
      const oven = this.camp.near(plan, this.eye, 2.5, this.forward), done = oven ? this.camp.baked(oven, days).length : 0;
      if (oven && done) return { label: `${plan === 'four' ? 'Défourner' : 'Décrocher'} (${done})`, run: () => this.unload(oven) };
    }
    const plot = this.camp.near('parcelle', this.eye, 2.2, this.forward);
    if (plot?.crop && this.camp.ripe(plot, days) >= 1) return { label: `Récolter : ${plot.crop.matter.name}`, run: () => this.harvest(plot) };
    const pen = this.camp.penNear(this.eye, 1.5, this.forward), eggs = pen?.herd?.species === 'rale' ? given(pen.herd, days) : 0;
    if (pen && eggs) return { label: `Prendre les œufs (${eggs})`, run: () => {
      take(pen.herd!, eggs, this.climate.days);
      this.sound.play('prendre');
      if (!this.hand.busy) this.hand.play('prendre');
      this.receive(BASES.oeuf, eggs);
      this.announce(`+ ${eggs} ${BASES.oeuf.name}`);
      this.saveState();
    } };
    if (this.vitals.water < 0.88 && this.waterNear()) return { label: 'Boire', run: () => this.sip() };
    const door = this.camp.doorNear(this.eye, this.forward);
    const hatch = door ? null : this.camp.hatchNear(this.eye, this.forward);
    if (hatch) return { label: hatch.piece.ajar ? 'Fermer la porte' : 'Ouvrir la porte', run: () => {
      this.camp.turnHatch(hatch.s, hatch.piece);
      this.sound.play('batir');
      this.saveState();
    } };
    return door && { label: door.ajar ? 'Fermer la porte' : 'Ouvrir la porte', run: () => {
      this.camp.swing(door);
      this.sound.play('batir');
      this.saveState();
    } };
  }

  /** L'eau douce devant soi, s'il y en a. */
  private waterNear(): 'puits' | 'citerne' | 'courant' | null {
    if (this.camp.near('puits', this.eye, 2.2, this.forward)) return 'puits';
    const tank = this.camp.near('citerne', this.eye, 2.3, this.forward);
    if (tank && this.camp.wet(tank)) return 'citerne';
    return [0.6, 1.2, 1.9, 2.6].some((d) => freshAt(...this.ahead(d))) ? 'courant' : null;
  }

  private sip(): void {
    if (!this.hand.busy) this.hand.play('prendre');
    this.sound.play('eau');
    this.vitals.drink(SIP);
    if (this.known.has('source')) this.announce(this.vitals.water > 0.95 ? 'Plus soif' : 'De l’eau douce');
    this.discover('source');
  }

  /** Boire d'une outre, d'un pot ; les remplir, ou verser le pot dans une citerne. */
  private drinkGesture(m: Matter): Gesture | null {
    const source = this.waterNear(), rain = this.climate.rain > 0.3 && !this.sheltered, n = m.gulps ?? 0;
    if (m.plan === 'outre') {
      if ((source || rain) && n < SKIN) return { label: 'Remplir l’outre', motion: 'poser', run: () => {
        this.sound.play('eau');
        this.refit(m, skinned(m, SKIN));
        this.announce(`Outre pleine : ${SKIN} gorgées`);
        this.discover('source');
        this.saveState();
      } };
      if (!n) return { label: 'Boire', run: () => this.toast('Elle est vide. Une source, une rivière ou l’averse la remplirait.') };
      return { label: `Boire (${n})`, motion: 'manger', run: () => {
        if (this.vitals.water > 0.95) return this.toast('Tu n’as pas soif.');
        this.vitals.drink(GULP);
        this.sound.play('eau');
        this.refit(m, skinned(m, n - 1));
      } };
    }
    if (m.plan !== 'eau') return null;
    const tank = this.camp.near('citerne', this.eye, 2.3, this.forward);
    const empty = () => {
      this.receive(m.keeps!);
      this.hold(m.keeps!);
      this.sound.play('eau');
      this.saveState();
    };
    if (tank && !this.camp.wet(tank)) return { label: 'Verser dans la citerne', motion: 'poser', run: () => {
      if (!this.spend(m)) return;
      tank.since = this.climate.days;
      this.camp.settleWater();
      empty();
    } };
    return this.vitals.water < 0.9 ? { label: 'Boire', motion: 'manger', run: () => {
      if (!this.spend(m)) return;
      this.vitals.drink(GULP * 1.6);
      empty();
    } } : null;
  }

  /** Amadouer une bête, garnir l'auge, traire. */
  private herdGesture(m: Matter): Gesture | null {
    const { days } = this.climate, pen = this.camp.penNear(this.eye, 1.5, this.forward), herd = pen?.herd;
    const beast = tempts(m) ? this.animals.tameable(this.eye, this.forward) : null;
    if (beast) return { label: `Tendre : ${m.name}`, motion: 'poser', again: true, run: () => {
      if (this.player.running || beast.tame || beast.gone > 0 || !this.spend(m)) return;
      this.sound.play('manger');
      const the = beast.kind.name.charAt(0).toUpperCase() + beast.kind.name.slice(1);
      if (!this.animals.offer(beast)) return this.announce(`${the} mange, et ne recule plus`);
      if (this.known.has('apprivoise')) this.toast(`${the} te suit, tant que tu tiens de quoi.`);
      this.discover('apprivoise');
    } };
    if (!pen) return null;
    if (tempts(m)) return { label: 'Garnir l’auge', motion: 'poser', again: true, run: () => {
      if (!herd) return this.toast('L’auge attend des bêtes. Amène ici celle qui te suit.');
      if (!this.bag.count(m.key)) return;
      if (!feed(herd, days)) return this.toast('L’auge déborde. Laisse-leur le temps.');
      this.spend(m);
      this.sound.play('manger');
      this.camp.settleWater();
      this.saveState();
    } };
    if (!herd) return null;
    if (m.plan === 'pot' && herd.species === 'chevre') {
      if (!given(herd, days)) return { label: 'Traire', run: () => this.toast(hungry(herd, days) ? 'Elle s’écarte. L’auge est vide, et elle n’a rien à donner.' : 'Rien encore. Laisse-lui le temps de brouter.') };
      return { label: `Traire (${given(herd, days)})`, motion: 'poser', again: Math.min(given(herd, days), this.bag.count(m.key)), run: () => {
        if (!given(herd, this.climate.days) || !this.spend(m)) return;
        take(herd, 1, this.climate.days);
        this.sound.play('eau');
        this.gain(milked(m));
        this.discover('lait');
        this.saveState();
      } };
    }
    if (m.plan === 'couteau' || m.plan === 'lance') return { label: 'Abattre une bête', motion: 'piquer', run: () => {
      const at = this.animals.cull(pen), { species } = herd;
      if (!at) return;
      this.sound.play('frapper');
      if (--herd.n < 1) delete pen.herd;
      this.later(FALL, () => this.quarter(species, at.x, at.z));
      this.blunt(m, 0.5);
      this.camp.settleWater();
      this.saveState();
    } };
    return null;
  }

  /** Celle qui te suivait est entrée. */
  /** L'enclos se reprend ; les bêtes sortent, et suivent jusqu'au prochain. */
  private unpen(pen: Structure): void {
    if (this.drove) return this.toast('D’autres bêtes attendent déjà un enclos. Installe-les d’abord.');
    const herd = pen.herd!, { many } = STOCK[herd.species];
    this.drove = { x: pen.x, z: pen.z, herd, loose: true };
    this.animals.shift(pen, this.drove);
    delete pen.herd;
    this.dismantle(pen, -1);
    this.toast(herd.n > 1 ? `Les ${many} sortent une à une et se rangent derrière toi. Un enclos posé près d’elles, et elles y rentreront.` : 'La bête sort et se range derrière toi. Un enclos posé près d’elle, et elle y rentrera.');
  }
  /** La bande marche dans tes pas, t'attend si tu t'éloignes, et entre dans le premier enclos où il y a de la place. */
  private herdOn(dt: number): void {
    const { drove, eye } = this;
    if (!drove) return;
    const dx = eye.x - drove.x, dz = eye.z - drove.z, d = Math.hypot(dx, dz);
    if (d > 3.4 && d < 26 && !this.player.aboard && !this.player.perched) {
      const step = Math.min(d - 3.4, dt * Math.min(5, 1 + d * 0.5)), x = drove.x + (dx / d) * step, z = drove.z + (dz / d) * step;
      if (heightAt(x, z) > seaAt(x, z) - 0.2) [drove.x, drove.z] = [x, z];
    }
    const { herd } = drove, pen = this.camp.pens.find((s) => !s.theirs && room(s.herd, herd.species) && Math.hypot(s.x - drove.x, s.z - drove.z) < PEN.r + 3);
    if (!pen) return;
    const old = pen.herd, n = old ? Math.min(herd.n, STOCK[herd.species].most - old.n) : herd.n;
    if (old) old.n += n;
    else pen.herd = { ...herd, n };
    this.animals.shift(drove, pen, n);
    herd.n -= n;
    if (herd.n < 1) this.drove = null;
    this.camp.settleWater();
    this.toast(this.drove ? 'L’enclos est plein. Le reste de la bande te suit toujours.' : 'Elles reconnaissent la barrière, et la passent une à une.');
    this.saveState();
  }

  private penned(pen: Structure, species: Stock): void {
    if (pen.herd?.n) pen.herd.n++;
    else pen.herd = founded(species, this.climate.days);
    const { n } = pen.herd;
    this.camp.settleWater();
    this.toast(n > 1 ? `Elle saute la barrière et rejoint les autres. ${n} ${STOCK[species].many}, à présent.` : 'Un bond, et elle est dedans. L’auge est vide : pense à la garnir.');
    this.saveState();
  }

  /** La faucille : tout ce qui est mûr alentour d'un seul geste, ou les hautes herbes. */
  private reapGesture(m: Matter): Gesture | null {
    if (m.plan !== 'faucille') return null;
    const { days } = this.climate, ripe = this.camp.built.filter((s) => s.crop && !s.theirs && Math.hypot(s.x - this.eye.x, s.z - this.eye.z) < SWATH && this.camp.ripe(s, days) >= 1);
    if (ripe.length) return { label: ripe.length > 1 ? `Moissonner (${ripe.length})` : 'Moissonner', motion: 'frapper', run: () => {
      for (const s of ripe) if (s.crop && this.camp.ripe(s, this.climate.days) >= 1) this.harvest(s, 1);
      this.blunt(m, 0.4);
    } };
    const [x, z] = [1.5, 2.3, 0.8].map((d) => this.ahead(d)).find(([a, b]) => meadow(a, b, heightAt(a, b)) >= 0.5) ?? [NaN, NaN];
    if (Number.isNaN(x)) return null;
    const key = `${Math.round(x / MOWN)},${Math.round(z / MOWN)}`, h = heightAt(x, z);
    if (days - (this.mown.get(key)?.day ?? -9) < 1) return { label: 'Faucher', run: () => this.toast('Déjà couché. Demain, l’herbe aura repoussé.') };
    return { label: 'Faucher', motion: 'frapper', again: true, run: () => {
      if (this.climate.days - (this.mown.get(key)?.day ?? -9) < 1) return;
      this.mown.set(key, { x, z, day: this.climate.days });
      this.regrow();
      this.sound.play('entailler');
      this.effects.particles.burst('feuille', new THREE.Vector3(x, h + 0.4, z), 16);
      const n = 1 + (Math.abs(Math.round(x * 7 + z * 13)) % 2) + Math.round(this.skill('semence') * 0.5);
      this.receive(BASES.epis, n);
      this.announce(`+ ${n} ${BASES.epis.name}`);
      this.discover('faux');
      this.blunt(m, 0.4);
    } };
  }
  /** Carrés d'herbe couchés, et le jour où ils l'ont été. */
  private readonly mown = new Map<string, { x: number; z: number; day: number }>();
  private regrow(): void {
    for (const [k, c] of this.mown) if (this.climate.days - c.day >= 1) this.mown.delete(k);
    this.camp.bare('fauche', [...this.mown.values()].map(({ x, z }) => ({ x, z, radius: 1.25 })));
  }

  /** Lampes de chemin : elles s'allument à la brune ; seule la plus proche éclaire vraiment. */
  private readonly lantern = new THREE.Object3D();
  private near: Structure | THREE.Vector3 | THREE.Object3D | null = null;
  private lampsOn(sun: number): void {
    nightLit.value = Math.max(0, Math.min(1, (0.14 - sun) / 0.12));
    let best: Structure | null = null, least = 22;
    if (nightLit.value > 0.2) for (const s of this.camp.built) {
      const d = Math.hypot(s.x - this.eye.x, s.z - this.eye.z);
      if (s.matter.plan === 'reverbere' && d < least) [best, least] = [s, d];
    }
    // Le feu d'une tour porte plus loin qu'une lampe de chemin.
    const dock = nightLit.value > 0.2 ? this.world.settlers?.marks.beacons.find((f) => Math.hypot(f.x - this.eye.x, f.z - this.eye.z) < Math.min(least, 14)) ?? null : null, blaze = nightLit.value > 0.2 ? this.world.settlers?.marks.fires.find((f) => Math.hypot(f.x - this.eye.x, f.z - this.eye.z) < Math.min(least, 18)) ?? null : null, mast = nightLit.value > 0.2 ? this.raft.lamp : null;
    const now = mast && (this.player.aboard || Math.hypot(this.raft.group.position.x - this.eye.x, this.raft.group.position.z - this.eye.z) < least) ? mast : blaze ?? dock ?? best;
    // Celle du bateau se balance avec lui.
    if (now && now === mast) mast.getWorldPosition(this.lantern.position).y -= 0.4;
    if (now === this.near) return;
    this.near = now;
    if (!now) return this.effects.unglow(this.lantern);
    const high = now === blaze;
    if (high) this.lantern.position.copy(blaze!);
    else if (now === dock) this.lantern.position.copy(dock!);
    else if (now === best) this.lantern.position.copy(lampAt(best!)).y -= 0.6;
    this.effects.glow(this.lantern, 0xffa24e, high ? 26 : 9, Infinity, high ? 0.12 : 0.05);
  }

  /** Sort la fournée, et ce que le feu a rendu avec elle. */
  private unload(four: Structure): void {
    const out = this.camp.unload(four, this.climate.days);
    this.sound.play(four.matter.plan === 'four' ? 'defourner' : 'prendre');
    if (!this.hand.busy) this.hand.play('prendre');
    for (const m of out) this.receive(m);
    this.announce(out.map((m) => `+ ${m.name}`).join('   '));
    for (const m of out) for (const id of forgings(m)) this.discover(id);
    this.saveState();
  }

  private harvest(plot: Structure, more = 0): void {
    const picked = reap(plot.crop!, this.climate.days);
    picked[0][1] += Math.round(this.skill('semence')) + more;
    this.camp.sow(plot, undefined);
    this.sound.play('croissance');
    if (!this.hand.busy) this.hand.play('prendre');
    for (const [m, n] of picked) this.receive(m, n);
    this.announce(picked.map(([m, n]) => `+ ${n} ${m.name}`).join('   '));
    this.discover('recolte');
    if (picked.some(([m]) => isVariety(m))) this.discover('variete');
    this.saveState();
  }

  /** Le feu brûle-t-il dans ce four ? */
  private burning(four: Structure): boolean {
    const [x, z] = this.camp.mouth(four);
    return !!this.effects.fireNear(new THREE.Vector3(x, 0, z), 0.5);
  }

  /** Devant un four : enfourner ce que sa chaleur changerait. Devant un feu ouvert, comprendre qu'il ne suffit pas. */
  private kilnGesture(m: Matter): Gesture | null {
    const rack = this.camp.near('fumoir', this.eye, 2.5, this.forward);
    if (rack && smoke(m)) {
      if (!this.burning(rack)) return { label: 'Suspendre', run: () => this.toast('Pas de fumée, rien ne sèche. Tiens d’abord ce qui brûle, et allume dessous.') };
      return { label: 'Suspendre', motion: 'poser', again: Math.min(this.bag.count(m.key), this.camp.spare(rack)), run: () => {
        if (!this.bag.count(m.key)) return;
        if (!this.camp.load(rack, m, this.climate.days)) return this.toast('La claie est pleine. Laisse faire la fumée.');
        this.spend(m);
        this.sound.play('cuire');
        this.announce('Il faut laisser faire la fumée');
        this.saveState();
      } };
    }
    if (m.plan === 'soufflet') {
      const at = this.camp.near('four', this.eye, 2.7, this.forward);
      if (!at) return { label: 'Souffler', run: () => {
        const fire = this.effects.fireNear(this.eye, 2.6);
        this.toast(fire ? 'La flamme se couche et blanchit, puis retombe. À l’air libre, la chaleur s’enfuit : il lui faudrait une voûte.' : 'Un souffle, et rien à attiser. Sa place est contre un four.');
      } };
      if (at.blown) return { label: 'Fixer au four', run: () => this.toast('Il en a déjà un.') };
      return { label: 'Fixer au four', motion: 'poser', run: () => {
        if (!this.spend(m)) return;
        this.camp.blow(at, m);
        this.sound.play('batir');
        this.toast('La tuyère entre sous la voûte. Au premier souffle, la braise passe du rouge au blanc.');
        this.saveState();
      } };
    }
    if (!bake(m)) return null;
    const four = this.camp.near('four', this.eye, 2.5, this.forward);
    if (!four) return (m.plan || m.melts) && this.effects.fireNear(this.eye, 2.6)
      ? { label: 'Cuire', run: () => this.toast(m.melts ? 'Elle noircit, et rien de plus. Il faudrait une chaleur enfermée.' : 'La terre sèche, craque, et reste de la terre. Il faudrait une chaleur enfermée.') } : null;
    if (heatOf(m) > this.camp.heat(four)) return { label: 'Mettre au four', run: () => this.toast('La braise n’est pas assez vive : la pierre noircirait, et rien de plus. Il faudrait lui donner du souffle.') };
    if (!this.burning(four)) return { label: 'Mettre au four', run: () => this.toast('La voûte est froide. Tiens d’abord ce qui brûle, face à la gueule, et allume.') };
    return { label: 'Mettre au four', motion: 'poser', again: Math.min(this.bag.count(m.key), this.camp.spare(four)), run: () => {
      if (!this.bag.count(m.key)) return;
      if (!this.camp.load(four, m, this.climate.days)) return this.toast('Le four est plein. Laisse finir cette fournée.');
      this.spend(m);
      this.sound.play('cuire');
      this.announce('Il faut laisser faire la chaleur');
      this.saveState();
    } };
  }

  /** Ouvrir la terre, semer, puiser, arroser. */
  private fieldGesture(m: Matter): Gesture | null {
    const { days, rain } = this.climate, plot = this.camp.near('parcelle', this.eye, 2.2, this.forward);
    if (m.plan === 'houe' && !plot) return { label: 'Retourner la terre', motion: 'frapper', run: () => this.till() };
    if (m.plan === 'pot') {
      const pour = (text: string) => () => {
        if (!this.spend(m)) return;
        const full = filled(m);
        this.sound.play('eau');
        this.receive(full);
        this.hold(full);
        this.toast(text);
        this.discover('eau');
      };
      const spots = [1, 1.8, 2.6].map((d) => this.ahead(d));
      if (this.camp.near('puits', this.eye, 2.2, this.forward)) return { label: 'Puiser', motion: 'poser', run: pour('Le pot remonte en cognant la pierre. L’eau est noire, glacée, et douce.') };
      if (this.waterNear() === 'citerne') return { label: 'Puiser', motion: 'poser', run: pour('L’eau du ciel, un peu tiède, et douce.') };
      if (spots.some(([x, z]) => freshAt(x, z))) return { label: 'Puiser', motion: 'poser', run: pour('L’eau vient de la montagne. Elle est froide, et douce.') };
      if (rain > 0.3 && !this.sheltered) return { label: 'Recueillir la pluie', motion: 'poser', run: pour('Le ciel remplit le pot.') };
      return spots.some(([x, z]) => heightAt(x, z) < seaAt(x, z) - 0.05) ? { label: 'Puiser', run: () => this.toast('De l’eau salée. Rien n’y pousse, rien n’y cuit.') } : null;
    }
    if (!plot) return null;
    if (m.plan === 'eau') {
      if (this.camp.moist(plot, days)) return { label: 'Arroser', run: () => this.toast('La terre est encore sombre : elle a ce qu’il lui faut.') };
      if (!plot.crop) return { label: 'Arroser', run: () => this.toast('Rien n’est semé ici.') };
      return { label: 'Arroser', motion: 'poser', again: true, run: () => {
        if (!this.spend(m)) return;
        this.sound.play('eau');
        this.effects.particles.burst('embrun', new THREE.Vector3(plot.x, heightAt(plot.x, plot.z) + 0.3, plot.z), 14);
        this.camp.sow(plot, { ...plot.crop!, water: [...plot.crop!.water, days] });
        this.receive(m.keeps!);
        this.hold(m.keeps!);
        this.saveState();
      } };
    }
    if (plot.crop) return null;
    if (sprouts(m)) return { label: `Semer : ${m.name}`, motion: 'poser', again: true, run: () => {
      if (!this.spend(m)) return;
      this.sound.play('creuser');
      const crop: Crop = { matter: m, since: this.climate.days, water: [], ...(this.camp.pens.some((s) => s.herd && !hungry(s.herd, days) && Math.hypot(s.x - plot.x, s.z - plot.z) < MANURE) && { rich: true }) };
      for (const s of this.camp.built) if (s !== plot && s.crop && Math.hypot(s.x - plot.x, s.z - plot.z) < DRIFT) mingle(crop, s.crop);
      this.camp.sow(plot, crop);
      this.camp.settleWater();
      this.toast(this.camp.irrigated(plot) ? 'La terre se referme dessus. L’eau de la conduite s’en charge.' : crop.rich ? 'La terre est grasse, si près des bêtes. Cela ira vite.' : this.camp.moist(plot, days) ? 'La terre se referme dessus. Elle a bu, cela ira vite.' : 'La terre se referme dessus. Elle est claire, et elle a soif.');
      this.discover('parcelle');
      this.saveState();
    } };
    return !m.plan && m.props.vivant >= 0.2 ? { label: `Semer : ${m.name}`, run: () => this.toast('Cela pourrirait sans lever.') } : null;
  }

  /** Un coup de houe ; au troisième, la parcelle est ouverte. */
  private till(): void {
    const at = this.ahead(1.6), t = this.tilled, near = Math.hypot(t.x - at[0], t.z - at[1]) < 1 && t.n > 0, [x, z] = near ? [t.x, t.z] : at;
    const h = heightAt(x, z), rock = [[0, 0], [0.8, 0.6], [-0.8, 0.6], [0.8, -0.6], [-0.8, -0.6]].some(([a, b]) => this.items.groundAt(x + a, z + b) > heightAt(x + a, z + b) + 0.12);
    if (h < 1.3) return this.toast('Du sable et du sel. Rien n’y prendrait.');
    if (slopeAt(x, z) > 0.4) return this.toast('Trop pentu : la première pluie emporterait la terre.');
    if (rock || this.world.forest.near(x, z, 1.2)) return this.toast('La lame bute sur de la pierre ou des racines.');
    if (this.camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < (s.matter.plan === 'parcelle' ? 2 : 2.7))) return this.toast('Trop près de ce qui est déjà là.');
    if (isle.id === 'grande' && Math.hypot(x - HEARTHSIDE.x, z - HEARTHSIDE.z) < 6) return this.toast('Pas ici : c’est leur place.');
    this.sound.play('creuser');
    this.effects.particles.burst('motte', new THREE.Vector3(x, h + 0.1, z), 16);
    this.effects.particles.burst('poussiere', new THREE.Vector3(x, h + 0.1, z), 7);
    this.tilled = { x, z, n: near ? t.n + 1 : 1 };
    if (this.tilled.n < STROKES) return;
    this.tilled.n = 0;
    this.camp.place({ matter: PLOT, x, z, yaw: Math.atan2(this.eye.x - x, this.eye.z - z) });
    this.toast('La terre est ouverte. Elle attend quelque chose qui vit encore.');
    this.saveState();
  }

  /** Vide la nasse, et la remet à l'eau. */
  private lift(trap: Structure, n: number): void {
    trap.since = this.climate.days;
    this.sound.play('eau');
    this.effects.particles.burst('embrun', new THREE.Vector3(trap.x, seaAt(trap.x, trap.z) + 0.1, trap.z), 14);
    if (!this.hand.busy) this.hand.play('prendre');
    // N'y entre que ce qui passe par le col.
    const spot = this.spotAt(trap.x, trap.z), caught = new Map<Matter, number>();
    for (let i = 0; i < n; i++) {
      const id = speciesAt(spot, Math.random()), kept = FISHES[id].power < 0.65 ? id : 'sar', m = fishOf({ id: kept });
      this.beasts.take(kept, weighFish(kept, Math.random() * 0.6));
      caught.set(m, (caught.get(m) ?? 0) + 1);
    }
    for (const [m, k] of caught) this.receive(m, k);
    this.announce([...caught].map(([m, k]) => `+ ${k} ${m.name}`).join('   '));
    this.saveState();
  }

  private setTrap(m: Matter): void {
    const [x, z] = this.ahead(1.7), h = heightAt(x, z);
    if (h > seaAt(x, z) - 0.3) return this.toast('Il lui faut assez d’eau pour la couvrir à moitié.');
    if (h < -1.15) return this.toast('Trop profond : tu ne pourrais plus la relever.');
    if (this.camp.trapNear(new THREE.Vector3(x, 0, z), 5)) return this.toast('Trop près de l’autre : elles se voleraient la prise.');
    if (!this.spend(m)) return;
    this.sound.play('eau');
    this.camp.place({ matter: m, x, z, yaw: Math.atan2(this.forward.x, this.forward.z), since: this.climate.days });
    this.toast('Elle s’enfonce, et l’eau se referme. Reviens plus tard.');
    this.saveState();
  }

  private bedStep(): string | null {
    return this.bedHere() ? 'Dormir' : null;
  }
  /** Où l'on dormirait ici : la litière d'une maison, à défaut son plancher ; sinon l'abri voisin. */
  private bedHere(): { x: number; z: number; state: ShelterState } | null {
    const p = this.player.position, room = this.camp.roomAt(p.x, p.z, this.player.feet), couch = room && this.camp.couchNear(p.x, p.z, this.player.feet);
    if (couch) return { ...couch, state: { ...room, bed: true } };
    // Une litière attend dans une autre pièce : on ne propose pas de dormir n'importe où.
    if (room) return room.beds ? null : { x: p.x, z: p.z, state: room };
    const s = this.camp.shelterNear(p.x, p.z, 2.4), state = s && this.camp.state(s);
    return state?.roof ? { x: s!.x, z: s!.z, state } : null;
  }

  private sleep(): void {
    const bed = this.bedHere(), state = bed?.state;
    if (!bed || !state?.roof) return;
    replay('faint');
    const night = this.climate.sun[1] < 0.12;
    this.vitals.sleep((state.bed ? 0.5 : 0) + 0.5 * (1 - Math.min(1, state.exposure / 0.6)));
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
  private discover(id: DiscoveryId, more = ''): void {
    if (this.known.has(id)) return;
    this.known.add(id);
    const d = discovery(id);
    this.diary.note(this.climate.days, 'trouve', d.name);
    this.toast(`Découverte : ${d.name}. ${more || d.note}`);
    this.sound.play('decouverte');
    this.ripen();
    this.tellNews();
    this.saveState();
  }

  /** Graine de la partie : ce qui est tiré au sort l'est d'après elle. */
  private seed = isle.seed || Math.floor(Math.random() * 2 ** 32);
  private era = 0;
  private knacks: Knack[] = [];
  /** Âges accomplis au cercle de pierres, d'où que l'on soit. */
  private get turns(): number {
    return this.world.awakening?.circle.age ?? this.lands.grande?.waking?.age ?? 0;
  }
  private skill(k: Knack): number {
    return mastery(this.knacks, k);
  }

  /** L'époque où l'on est, relue après chaque trouvaille ; `quiet` : à l'ouverture d'une partie, sans rien annoncer. */
  private ripen(quiet = false): void {
    const now = eraOf(this.known, this.turns), more = now > this.era;
    this.era = now;
    this.attune();
    if (quiet || !more) return;
    const { name, dawn } = eraName(now, this.seed);
    this.diary.note(this.climate.days, 'ere', name.charAt(0).toLowerCase() + name.slice(1));
    // On laisse d'abord lire la trouvaille qui l'a ouvert.
    this.later(5.5, () => {
      if (this.era !== now) return;
      const el = document.getElementById('era')!;
      el.replaceChildren(...[['strong', name], ['p', dawn], ['small', 'Tes mains ont appris quelque chose. Le carnet attend que tu choisisses.']].map(([tag, text]) => Object.assign(document.createElement(tag), { textContent: text })));
      replay('era');
      this.sound.play('ere');
      this.tellNews();
    });
  }
  /** Ce que les tours de main et l'époque changent autour de soi. */
  /** Les îles lointaines où l'on a posé le pied : d'autres peuvent y vivre, et venir te voir. */
  private towns(): Town[] {
    return Object.entries(this.lands).flatMap(([id, g]) => (farNumber(id) && g?.since !== undefined ? [{ n: farNumber(id)!, since: g.since, help: g.help ?? 0 }] : [])).sort((a, b) => a.n - b.n);
  }
  private attune(): void {
    const far = cargo(this.seed, this.lands, this.climate.days);
    const { folk, arrivals } = this.world, charm = 1 + 0.25 * this.skill('troc');
    if (folk) Object.assign(folk.meeting, { era: this.era, charm });
    if (folk) folk.seed = this.seed;
    if (this.world.settlers) Object.assign(this.world.settlers.rules, { seed: townSeed(this.seed, isle.id), colony: isle.far ? colonyOf(this.seed, isle.far.n, this.landed, this.lands[isle.id]?.help) : null, towns: this.towns(), cargo: far, era: this.era, known: this.seen.flatMap((id) => farNumber(id) || []) });
    arrivals.trade = this.known.has('terre') ? { seed: this.seed, era: this.era, far } : null;
    this.camp.haste = 1 / (1 + 0.6 * this.skill('four'));
    this.vitals.hunger = 1 / (1 + 0.3 * this.skill('faim'));
    this.raft.drive = 1 + 0.12 * this.skill('mer');
    this.player.stride = 1 + 0.08 * this.skill('marche');
  }
  private learn(k: Knack): void {
    if (this.era <= this.knacks.length) return;
    this.knacks.push(k);
    this.attune();
    this.sound.play('decouverte');
    this.announce(KNACKS[k][0]);
    this.tellNews();
    this.saveState();
  }

  /** Le bouton du carnet dit combien d'idées nouvelles y attendent. */
  private tellNews(): void {
    const book = document.getElementById('open-book')!, n = this.bench.news;
    book.classList.toggle('news', n > 0);
    book.lastElementChild!.textContent = n ? String(n) : '';
  }

  /** Coups déjà donnés depuis le dernier cran d'usure, en part de ce que le fil tient. */
  private strain = new Map<string, number>();
  /** Combien de fois on a réfléchi à chaque idée. */
  private readonly pondered = new Map<DiscoveryId, number>();
  private readonly diary = new Diary();
  /** Dernier matin où une pensée est venue. */
  private morning = 0;
  /** Matières déjà tenues pendant cette partie : on ne dit leur usage qu'une fois. */
  private readonly met = new Set<string>();

  /** Un outil change d'état sans quitter la main ni sa place à la ceinture. */
  private refit(old: Matter, next: Matter): void {
    if (!this.bag.count(old.key)) return;
    this.strain.delete(old.key);
    this.belt.rename(old.key, next.key);
    if (this.held?.key === old.key) this.held = next;
    this.bag.swap(old, next);
    if (this.bag.count(old.key)) this.belt.offer(old.key);
  }

  /** Chaque coup use un peu le fil de ce qu'on tient ; rend l'outil tel qu'il est après. */
  private blunt(m: Matter, share = 1): Matter {
    if (!edged(m) || wearOf(m).dull >= DULLEST) return m;
    const done = (this.strain.get(m.key) ?? 0) + share / lasts(m) / (1 + 0.5 * this.skill('fil'));
    if (done < 1) {
      this.strain.set(m.key, done);
      return m;
    }
    const next = dulled(m);
    this.refit(m, next);
    this.toast(['Le coup glisse un peu : le fil s’arrondit.', 'Le fil est rond. Contre une roche, il se redresserait.', 'Cela ne coupe plus, cela cogne. Il lui faudrait une roche, ou un établi.'][wearOf(next).dull - 1]);
    this.saveState();
    return next;
  }

  /** Ce qui, devant soi, rendrait son fil à une lame : un établi, sinon la roche. */
  private whetstone(): 'etabli' | 'roche' | null {
    if (this.camp.chestNear(this.eye, 2.3, this.forward)?.matter.plan === 'atelier') return 'etabli';
    return [0.9, 1.3, 1.7].some((d) => {
      const [x, z] = this.ahead(d);
      return this.items.groundAt(x, z, 3) > heightAt(x, z) + 0.3;
    }) ? 'roche' : null;
  }

  private hone(m: Matter, gentle: boolean): void {
    const next = honed(m, gentle), { dull, thin } = wearOf(next), [x, z] = this.ahead(0.9);
    this.refit(m, next);
    this.sound.play('affuter');
    this.effects.particles.burst('etincelle', new THREE.Vector3(x, this.eye.y - 0.45, z), 5);
    this.toast(dull ? 'Le fil revient. Encore une passe.'
      : gentle ? 'Le fil accroche l’ongle, et la lame n’y a rien perdu.'
      : thin >= THINNEST ? 'Le fil est revenu, sur une lame bien mince. Elle en réclamera souvent.' : 'Le fil accroche l’ongle. La roche a mangé un peu de lame.');
    this.discover('fil');
    this.saveState();
  }

  /** Met au sac et l'annonce d'un mot. */
  private gain(m: Matter): void {
    this.sound.play('prendre');
    this.receive(m);
    // La première fois, on devine à quoi cela servirait : c'est de là que naissent les idées.
    const roles = this.met.has(m.key) || m.plan ? [] : rolesOf(m, usesOf(m)).slice(0, 2).map((r) => ROLE_INFO[r].name);
    this.met.add(m.key);
    this.announce(`+ ${m.name} (${this.bag.count(m.key)})${roles.length ? `, peut servir de ${roles.join(' ou de ')}` : ''}`);
    if (isVariety(m) && this.known.has('age')) this.discover('sauvage');
  }

  /** Tout ce qui entre au sac passe par ici : un outil neuf va droit à la ceinture. */
  private receive(m: Matter, n = 1): void {
    this.world.awakening?.circle.note(m);
    if (!this.bag.count(m.key)) this.bench.mark(m);
    if (isTool(m)) this.belt.place(m.key, (k) => this.isToolKey(k));
    this.bag.add(m, n);
    if (this.started && isle.far?.kin.some((k) => k.key === m.key)) this.discover('endemique');
  }

  private isToolKey(key: string): boolean {
    const s = this.bag.list().find((x) => x.matter.key === key);
    return !!s && isTool(s.matter);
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
      const { target } = this, { matter, home } = target;
      // Un panier au bras : on prend d'un geste tout ce qui se ressemble alentour.
      const like = this.owns('panier') ? this.items.pickups.filter((p) => p !== target && p.away <= 0 && p.matter.key === matter.key && Math.hypot(p.home.x - home.x, p.home.z - home.z) < SWEEP).slice(0, 7) : [];
      for (const p of [target, ...like]) {
        this.effects.unglow(p.object);
        if (p.tag) this.world.arrivals.found.add(p.tag);
        this.items.fetch(p);
      }
      this.target = null;
      if (!this.hand.busy) this.hand.play('prendre');
      if (like.length) this.receive(matter, like.length);
      if (target.natural && Math.random() < 0.2 * this.skill('glane')) this.receive(matter);
      this.gain(matter);
      const root = target.native ? matter.key : matter.key.split('~')[0];
      if (target.natural && !target.afloat && this.rare.has(root)) this.chart.note(`m:${root}`, home.x, home.z);
      if (matter === BASES.etoile) this.discover('etoiles');
      if (!this.held && !this.free) this.hold(matter);
      return;
    }
    const step = this.raftStep();
    if (!step) {
      const found = this.searchStep();
      if (found) return this.search(found.id);
      const home = this.runeStep() ?? this.homeStep();
      return home ? home.run() : this.sleep();
    }
    if (step === 'Monter à bord') {
      this.player.climb(LADDER.top, deckAt);
      this.sound.play('batir');
      this.discover('bord');
      return;
    }
    if (step.startsWith('Regagner')) return this.player.board(this.raft.group);
    this.raft.keep();
    if (step === 'Embarquer') this.player.board(this.raft.group);
    else this.alight();
    this.saveState();
  }

  /** Quitte le bateau, sur les planches s'il est à couple. */
  private alight(): void {
    const planks = this.quayside(), { x, z } = this.raft.group.position;
    if (planks) this.player.land(...planks, this.camp.deckAt(...planks) ?? undefined);
    else this.player.land(x, z);
  }

  private hold(matter: Matter | null): void {
    if (matter && matter.key === this.held?.key) {
      this.beltBar.show(matter);
      return;
    }
    if (this.lit) this.effects.unglow(this.lit);
    if (this.lamp) this.effects.unglow(this.lamp);
    this.lit = this.lamp = null;
    this.held = matter;
    if (matter) this.free = false;
    if (matter && isTool(matter)) this.belt.place(matter.key, (k) => this.isToolKey(k));
    this.beltBar.show(matter);
    const o = this.hand.hold(matter, this.items);
    if (!matter || !o) return;
    const light = usesOf(matter).eclairer;
    if (matter.plan === 'torche') {
      const flame = this.effects.flame(0.22, 0.34);
      this.hand.upright(flame, o);
      this.effects.glow(flame, 0xff8a3c, 3.2, Infinity, 0.3);
      this.lit = flame;
    } else if (matter.plan === 'fanal') {
      this.lamp = o;
      this.kindle();
    } else if (light > ABLE) {
      this.effects.glow(o, 0x4fe0c4, 7 * light);
      this.lit = o;
    }
  }

  /** Objet suivant de la ceinture, en passant par les mains vides. */
  private cycle(step: number): void {
    const key = this.belt.next(this.held?.key ?? null, step);
    const next = this.bag.list().find((s) => s.matter.key === key)?.matter;
    if (next) this.hold(next);
    else this.letGo();
  }

  /** Prend l'objet d'une place de la ceinture ; s'il est déjà en main, le range. */
  private draw(slot: number): void {
    const key = this.belt.all[slot], s = key && this.bag.list().find((x) => x.matter.key === key);
    if (!s) return this.toggleBench(true);
    if (key === this.held?.key) return this.letGo();
    this.hold(s.matter);
    this.announce(s.matter.name);
  }

  /** Début d'un appui : le geste proposé à cet instant est le seul que l'appui pourra répéter. */
  private press(finger: number): void {
    this.pull = true;
    this.finger = finger;
    this.series = this.gesture?.label ?? '';
    this.wait = HOLD;
  }

  private grasp(finger: number): void {
    this.grip = finger;
    this.reach = HOLD;
  }

  /** L'appui dure : on recommence. Une pièce après l'autre pour ce qui se pose, coup après coup pour ce qui se frappe. */
  private insist(dt: number): void {
    const g = this.gesture;
    if (this.pull && !this.line && !this.bench.open && g?.again && g.label === this.series) {
      this.wait -= dt;
      if (this.wait <= 0 && g.motion !== 'poser') this.use();
      else if (this.wait <= 0) {
        this.wait = PACE;
        g.run();
        if (!this.hand.busy) this.hand.play('poser');
      }
    }
    // Garder le doigt posé ramasse, en marchant, tout ce qui passe à portée.
    if (this.grip !== null && (this.reach -= dt) <= 0 && this.target && !this.bench.open) {
      this.reach = PACE;
      this.pick();
    }
  }

  private use(): void {
    // La ligne passe avant la fin du geste précédent : le poisson n'attend pas.
    if ((this.hand.busy && this.line?.phase !== 'prise') || this.bench.open || !this.gesture) return;
    const { motion, run } = this.gesture;
    if (motion) this.hand.play(motion, run);
    else run();
  }

  /** Rien à faire avec ce qu'on tient : propose ce qui, dans le sac, servirait ici. */
  private suggest(): Gesture | null {
    const best = (score: (m: Matter) => number): Gesture | null => {
      const top = this.bag.list().map((s) => s.matter).reduce<[Matter | null, number]>((a, m) => (score(m) > a[1] ? [m, score(m)] : a), [null, ABLE]);
      return top[0] && { label: `Prendre : ${top[0].name}`, run: () => this.hold(top[0]) };
    };
    if (this.player.aboard) return this.held?.plan === 'rame' ? null : best((m) => (m.plan === 'rame' ? 1 : 0));
    if (this.world.arrivals.mark(this.eye, this.forward)) return best((m) => (m.plan === 'pelle' ? 1 : 0)) ?? this.barehanded();
    const vein = this.world.veins.facing(this.eye, this.forward);
    if (vein?.left) return best((m) => 2 * (dent(m, vein.ore) ?? 0));
    const bite = (m: Matter) => Math.max(usesOf(m).trancher, usesOf(m).frapper * 0.6) * keenness(m);
    if (this.animals.within(this.eye, this.forward, 2.6)) return best((m) => bite(m) * (m.plan === 'lance' ? 2 : 1));
    if (this.world.forest.at(this.eye, this.forward) >= 0) return best((m) => bite(m) * (EDGE[m.plan ?? ''] ?? 1));
    const four = this.camp.near('four', this.eye, 2.5, this.forward), rack = this.camp.near('fumoir', this.eye, 2.5, this.forward), plot = this.camp.near('parcelle', this.eye, 2.2, this.forward);
    const pen = this.camp.penNear(this.eye, 1.5, this.forward), herd = pen?.herd, now = this.climate.days;
    const useful = herd && herd.fed - now < 1 ? best((m) => (tempts(m) ? 1 + m.props.souplesse - usesOf(m).nourrir : 0))
      : herd?.species === 'chevre' && given(herd, now) ? best((m) => (m.plan === 'pot' ? 1 : 0))
      : rack && this.burning(rack) ? best((m) => (smoke(m) ? usesOf(m).nourrir : 0))
      : four && this.burning(four) ? best((m) => (bake(m, this.camp.heat(four)) && (m.plan || m.melts) ? 1 : 0))
      : plot && !plot.crop ? best((m) => (sprouts(m) ? 1 + usesOf(m).nourrir : 0))
      : plot && !this.camp.moist(plot, this.climate.days) && this.camp.ripe(plot, this.climate.days) < 1 ? best((m) => (m.plan === 'eau' ? 1 : 0)) : null;
    if (useful) return useful;
    const home = this.camp.shelterNear(this.eye.x, this.eye.z, 2.8);
    const fit = home && best((m) => (placeFor(home.matter, home.parts ?? [], m) ? 1 : 0));
    if (fit) return fit;
    if (this.effects.fireNear(this.eye, 2.6)) return best((m) => (familyOf(m) === 'vivre' && cook(m) ? usesOf(m).nourrir : 0));
    return null;
  }

  /** Le geste découle des aptitudes de l'objet et de ce qui est devant le joueur. */
  private findGesture(): Gesture | null {
    return this.folkGesture() ?? this.yardGesture() ?? this.matGesture() ?? this.stoneGesture() ?? this.veinGesture() ?? this.ownGesture() ?? (this.held ? null : this.undoGesture(false) ?? (this.free ? this.shiftGesture() : null)) ?? this.suggest() ?? this.undoGesture();
  }

  /** Un grand ouvrage en chantier : y porter ce qui convient, hisser avec les autres, ou refuser l'endroit tant que rien n'est posé. */
  private yardGesture(): Gesture | null {
    const { settlers } = this.world, m = this.held, days = this.climate.days;
    if (!settlers || this.player.aboard) return null;
    if (!settlers.yardAhead(this.eye, this.forward)) return null;
    const { rules } = settlers, yard = rules.yard!, at = new THREE.Vector3(yard.x, heightAt(yard.x, yard.z) + 0.4, yard.z);
    if (gathered(rules.seed, yard)) return { label: yard.down ? 'Démonter avec eux' : 'Hisser avec eux', motion: 'prendre', again: true, run: () => {
      if (!rules.yard) return;
      this.sound.play('batir');
      this.effects.particles.burst('poussiere', at, 5);
      rules.pull(days);
      settlers.refresh();
      this.saveState();
    } };
    if (m && rules.suits(m)) return { label: `Apporter : ${m.name}`, motion: 'poser', again: this.bag.count(m.key), run: () => {
      if (!rules.suits(m) || !this.spend(m)) return;
      rules.offer(m);
      this.sound.play('assembler');
      settlers.refresh();
      const left = rules.yard ? tally(rules.seed, rules.yard) : '';
      this.toast(left ? `Au chantier, il manque encore : ${left}.` : 'Tout est là. Il ne reste qu’à hisser.');
      this.saveState();
    } };
    if (m) return null;
    // Mains vidées exprès, sur un tracé encore intact : on n'est pas venu pour porter.
    if (yard.down) return null;
    const fit = this.free && untouched(yard) ? null : this.bag.list().map((s) => s.matter).find((x) => !x.plan && rules.suits(x));
    if (fit) return { label: `Prendre : ${fit.name}`, run: () => this.hold(fit) };
    return !untouched(yard) ? null : { label: 'Arracher les piquets', motion: 'prendre', run: () => {
      const kept = yard.kept;
      if (!rules.uproot(days)) return;
      this.sound.play('creuser');
      settlers.refresh();
      this.toast(kept ? 'Tu roules la corde. Les fagots attendent : montre-leur une autre place.' : 'Tu roules la corde. Ils haussent les épaules, sans fâcherie : ce sera ailleurs.');
      this.saveState();
    } };
  }

  /** Mains vidées exprès : demander qu'un grand ouvrage aille ailleurs, puis montrer où. */
  private shiftGesture(): Gesture | null {
    const { settlers } = this.world;
    if (!settlers || this.player.aboard || this.player.perched) return null;
    const { rules } = settlers, own = this.undoGesture();
    if (own) return own;
    const yaw = Math.atan2(-this.forward.x, -this.forward.z), spot = settlers.place(...this.ahead(4.2), yaw);
    if (spot && !spot.far) return { label: `Planter ici : ${TITLES[spot.kind]}`, motion: 'poser', run: () => {
      if (!spot.fits) return this.toast(spot.kind === 'port' ? 'Ils secouent la tête : il faut un bord d’eau franc, assez de fond et le large devant. Montre-leur la mer, depuis la plage.' : 'Ils secouent la tête : trop de pente, ou trop de choses autour. Il lui faut un sol plat et dégagé.');
      if (!rules.replant(spot.at)) return;
      this.sound.play('batir');
      settlers.refresh();
      this.toast('Les piquets sont plantés, et les fagots suivent. Tout y est : il n’y a plus qu’à hisser.');
      this.saveState();
    } };
    const work = settlers.workAhead(this.eye, this.forward);
    if (!work || rules.colony || !rules.people) return null;
    return { label: `Faire déplacer : ${TITLES[work.kind]}`, motion: 'prendre', run: () => {
      if (rules.yard || rules.bundle) return this.toast('Ils ont déjà un chantier sur les bras. Un seul à la fois.');
      if (this.asked.n !== work.n || this.climate.days - this.asked.at > 0.02) {
        this.asked = { n: work.n, at: this.climate.days };
        return this.toast('Tu montres l’ouvrage, puis l’horizon. Ils hésitent : le démonter, vraiment ? Refais le geste, s’ils ont bien compris.');
      }
      if (!rules.lower(work.n)) return;
      this.sound.play('batir');
      settlers.refresh();
      this.toast('Ils ont compris. On va le descendre pièce par pièce, sans rien casser. Un coup de main irait plus vite.');
      this.saveState();
    } };
  }
  private asked = { n: -1, at: 0 };

  /** La natte de passage : regarder ce qui y est posé, ou proposer en échange ce qu'on tient. */
  private matGesture(): Gesture | null {
    const { arrivals } = this.world, i = arrivals.stall.facing(this.eye, this.forward), g = arrivals.stall.goods[i], m = this.held;
    if (!g || this.player.aboard) return null;
    if (!m) return { label: `Regarder : ${g.matter.name}`, run: () => {
      const roles = rolesOf(g.matter, usesOf(g.matter)).slice(0, 2).map((r) => ROLE_INFO[r].name);
      this.toast(`${g.matter.name}${roles.length ? `, qui peut servir de ${roles.join(' ou de ')}` : ''}. Au large, on attend de voir ce que tu tendrais.`);
    } };
    return { label: `Troquer contre : ${g.matter.name}`, motion: 'poser', run: () => {
      const { done, text } = haggle(m, g, 1 + 0.25 * this.skill('troc'));
      this.toast(text);
      if (!done || !this.spend(m)) return;
      arrivals.traded(i);
      this.later(0.7, () => {
        this.gain(g.matter);
        this.discover('natte');
        this.saveState();
      });
    } };
  }

  /** Devant un filon : l'entamer, ou comprendre ce qui manque. */
  private veinGesture(): Gesture | null {
    const vein = this.player.aboard || this.player.perched ? null : this.world.veins.facing(this.eye, this.forward), m = this.held;
    if (!vein) return null;
    const name = LODE_NAMES[vein.ore]!, share = dent(m, vein.ore);
    if (m && share === null) return null;
    if (!vein.left) return { label: 'Tâter la roche', run: () => this.toast('La veine est vidée. Il s’en ouvrira une autre, ailleurs.') };
    if (!m) return this.suggest() ?? { label: `Tâter la ${name}`, run: () => this.toast('Elle court dans la roche, et ne s’arrache pas à la main. Il faudrait du lourd, ou mieux, une pointe de métal au bout d’un manche.') };
    return { label: `Entamer la ${name}`, motion: 'frapper', again: true, run: () => this.mine(vein, m, share!) };
  }

  private mine(vein: Vein, m: Matter, share: number): void {
    const at = new THREE.Vector3(vein.x, vein.y + 0.55, vein.z), out = this.eye.clone().sub(at).setY(0).normalize();
    at.addScaledVector(out, 0.62);
    this.sound.play('frapper');
    this.effects.particles.burst('etincelle', at, share ? 7 : 12, out);
    if (!share) return this.toast(m.plan === 'pic' ? 'La pointe s’écrase et glisse. Cette pierre veut un métal plus ferme.' : 'La masse sonne, la pierre ne bouge pas. Il faudrait une pointe.');
    this.effects.particles.burst('poussiere', at, 6, out);
    const n = this.world.veins.strike(vein, share * (1 + 0.6 * this.gift('durete')), this.climate.days);
    if (!n) return;
    const extra = Math.random() < 0.34 * this.skill('veine') ? 1 : 0;
    for (let i = 0; i < n + extra; i++) this.toss(BASES[vein.ore], at.clone(), out.clone().applyAxisAngle(UP, (i - (n + extra - 1) / 2) * 0.7 + 0.15).multiplyScalar(1.1).setY(1.3));
    this.discover('filon');
    if (this.world.veins.facing(this.eye, this.forward)?.left === 0) this.toast('La veine s’éteint dans la roche. Il s’en ouvrira une autre, ailleurs.');
    this.saveState();
  }

  private barehanded(): Gesture {
    return { label: 'Creuser', motion: 'poser', run: () => {
      this.sound.play('creuser');
      this.toast('Le sable mouillé se referme à mesure. Il faudrait du dur et du large, au bout d’un long manche.');
    } };
  }

  /** Ce que la mer cachait : deux coups de pelle, et le sable le rend. */
  private digGesture(): Gesture | null {
    const mark = this.world.arrivals.mark(this.eye, this.forward);
    if (!mark) return { label: 'Creuser', motion: 'frapper', run: () => {
      const [x, z] = this.ahead(1.3), rock = this.items.groundAt(x, z) > heightAt(x, z) + 0.1;
      this.sound.play(rock ? 'frapper' : 'creuser');
      if (!rock) this.effects.particles.burst(heightAt(x, z) > 2.6 ? 'motte' : 'sable', new THREE.Vector3(x, heightAt(x, z) + 0.1, z), 9);
      this.toast(rock ? 'La lame sonne sur la pierre.' : heightAt(x, z) > 2.6 ? 'De la terre, des racines. Rien n’a été caché ici.' : 'Du sable, encore du sable. C’est plus bas, là où la mer couvre d’ordinaire, qu’il y aurait à chercher.');
    } };
    return { label: 'Creuser', motion: 'frapper', run: () => {
      const { x, z } = mark;
      this.sound.play('creuser');
      this.effects.particles.burst('motte', new THREE.Vector3(x, heightAt(x, z) + 0.1, z), 16);
      this.pit = { key: mark.key, n: this.pit.key === mark.key ? this.pit.n + 1 : 1 };
      if (this.pit.n < DIGS) return;
      this.pit.n = 0;
      this.haul(buried(this.world.arrivals.dig(mark), mark.rank));
    } };
  }

  /** Avec ceux qui vivent ici : laisser une offrande, saluer, ou tendre ce qu'on tient. */
  private folkGesture(): Gesture | null {
    const { folk, settlers } = this.world, m = this.held;
    if (this.player.aboard) return null;
    // Chacun peut être chez l'autre : on répond selon qui il est, pas selon l'endroit.
    const met = settlers?.facing(this.eye, this.forward) ?? folk?.facing(this.eye, this.forward) ?? null, mate = met && isVillager(met) ? met : null;
    if (settlers && mate) return m
      ? { label: `Tendre : ${m.name}`, motion: 'poser', run: () => {
        const r = settlers.give(mate, m);
        if (r.taken) this.spend(m);
        if (r.back) this.later(1.4, () => this.gain(r.back!));
        this.toast(r.text);
        this.saveState();
      } }
      : { label: 'Saluer', motion: 'saluer', run: () => this.toast(settlers.greet(mate)) };
    if (!folk) return null;
    if (m && folk.slabAhead(this.eye, this.forward)) return { label: `Laisser sur la pierre : ${m.name}`, motion: 'poser', run: () => {
      if (!this.spend(m)) return;
      folk.offer(m);
      this.toast('Le vent tombe. Quelqu’un, là-bas, n’a pas bougé.');
      this.saveState();
    } };
    const who = met && !isVillager(met) ? met : null;
    if (!who) return null;
    if (!m) return { label: 'Saluer', motion: 'saluer', run: () => this.toast(folk.greet(who, this.climate.days).text) };
    return { label: `Tendre : ${m.name}`, motion: 'poser', run: () => {
      const r = folk.give(who, m);
      if (r.taken) this.spend(m);
      this.toast(r.text);
      if (r.back) this.later(1.1, () => {
        this.gain(r.back!);
        this.discover('echange');
        this.saveState();
      });
    } };
  }

  /** Au cercle : écouter une pierre, mains vides, ou lui tendre ce qu'on tient. */
  private stoneGesture(): Gesture | null {
    const a = this.world.awakening, stone = a && !this.player.aboard ? a.facing(this.eye, this.forward) : -1;
    if (!a || stone < 0) return null;
    const { circle } = a, m = this.held, { days } = this.climate, call = circle.calls(days).find((c) => c.stone === stone);
    if (!m) return { label: 'Poser la paume', motion: 'poser', run: () => {
      this.sound.play('pierre');
      this.toast(call?.lit ? 'Elle est tiède, et ne bat plus : elle a eu ce qu’elle attendait.'
        : call ? `Sous ta paume, la pierre bat. Elle attend ${murmur(call)}.`
        : circle.rests(days) ? 'Froide. Tout le cercle reprend souffle.' : 'Froide. Celle-ci n’appelle pas, mais d’autres luisent.');
    } };
    if (!call || call.lit) return null;
    return { label: `Tendre à la pierre : ${m.name}`, motion: 'poser', run: () => {
      const { wrong } = hear(m, call, circle.age);
      if (wrong.length) {
        this.sound.play('pierre');
        const [first, next] = wrong;
        return this.toast(next ? `La pierre reste froide : ${first}, et ${next}.` : `La pierre tiédit, puis renonce. Presque : ${first}.`);
      }
      const tone = ageHue(circle.age).getHex();
      if (!this.spend(m)) return;
      const got = circle.offer(m, stone, days);
      if (!got) return this.receive(m);
      const heart = a.heart(stone), spot = new THREE.Object3D();
      spot.position.copy(heart).y -= 0.5;
      this.sound.play('resonance');
      this.effects.glow(spot, tone, 16, got.closes ? 14 : 7, 0.12);
      this.effects.particles.burst('etincelle', heart, 14);
      // Autour du cercle, les choses oublient leur poids un moment.
      for (const p of this.items.pickups) if (p.home.distanceTo(heart) < 16) p.lift = got.closes ? 14 : 6;
      this.saveState();
      this.toast(CHANGES[got.gift][got.first ? 0 : 1]);
      this.later(6, () => this.discover('eveil'));
      if (got.closes) this.later(7, () => {
        this.sound.play('levitation');
        if (this.known.has('age')) this.toast('Le cercle se tait. Autour de toi, l’île change encore de couleur.');
        this.discover('age');
        this.ripen();
      });
    } };
  }

  /** Reprendre un ouvrage pièce par pièce, en commençant par celle qu'on regarde. `ground` : foyers, fours et parcelles aussi, quand rien d'autre n'est à faire. */
  private undoGesture(ground = true): Gesture | null {
    if (this.player.aboard || this.player.perched) return null;
    const chest = this.camp.chestNear(this.eye, 1.8, this.forward);
    if (chest) return { label: `Démonter : ${chest.matter.name}`, motion: 'prendre', run: () => (chest.stash!.list().length ? this.toast('Il n’est pas vide. Ouvre-le et reprends d’abord ce qu’il contient.') : this.dismantle(chest, -1)) };
    const trap = this.camp.trapNear(this.eye, 2, this.forward);
    if (trap) return { label: 'Reprendre la nasse', motion: 'prendre', run: () => {
      const n = this.camp.caught(trap, this.climate.days);
      if (n) this.lift(trap, n);
      this.dismantle(trap, -1);
    } };
    const part = this.camp.piece(this.eye, this.forward);
    if (part) return { label: `Démonter : ${FORM_NAMES[part.piece.form]}`, motion: 'prendre', run: () => {
      const why = this.camp.part(part.s, part.piece);
      if (why) return this.toast(why);
      this.builder.stir();
      this.receive(part.piece.matter);
      this.sound.play('batir');
      this.announce(`+ 1 ${part.piece.matter.name}`);
      this.saveState();
    } };
    const plot = ground && this.camp.near('parcelle', this.eye, 2, this.forward);
    if (plot && this.camp.ripe(plot, this.climate.days) < 1) return { label: plot.crop ? 'Arracher' : 'Combler la parcelle', motion: 'prendre', run: () => {
      const { crop } = plot;
      this.sound.play('creuser');
      if (crop) {
        this.camp.sow(plot, undefined);
        this.receive(crop.matter);
        this.announce(`+ 1 ${crop.matter.name}`);
      } else this.camp.undo(plot, -1);
      this.saveState();
    } };
    const hearth = ground && (this.camp.near('four', this.eye, 2.3, this.forward) ?? this.camp.near('fumoir', this.eye, 2.3, this.forward) ?? this.camp.near('foyer', this.eye, 2, this.forward) ?? this.camp.near('puits', this.eye, 2, this.forward) ?? this.camp.near('ponton', this.eye, 2, this.forward) ?? this.camp.near('citerne', this.eye, 2.2, this.forward) ?? this.camp.near('reverbere', this.eye, 1.9, this.forward) ?? this.camp.near('conduite', this.eye, 2.3, this.forward) ?? this.camp.near('roue', this.eye, 3.6, this.forward) ?? [this.camp.penNear(this.eye, 1.2, this.forward)][0]);
    if (hearth && hearth.theirs) return null;
    if (hearth && hearth.blown) return { label: 'Reprendre le soufflet', motion: 'prendre', run: () => {
      if (hearth.batch?.length) return this.toast('Une fournée est en cours : il doit souffler jusqu’au bout.');
      this.receive(hearth.blown!);
      this.announce(`+ 1 ${hearth.blown!.name}`);
      this.camp.blow(hearth);
      this.sound.play('batir');
      this.saveState();
    } };
    if (hearth && !this.effects.fireNear(new THREE.Vector3(hearth.x, 0, hearth.z), 0.6)) return { label: `Démonter : ${hearth.matter.name}`, motion: 'prendre', run: () => (hearth.herd ? this.unpen(hearth) : hearth.batch?.length ? this.toast(hearth.matter.plan === 'fumoir' ? 'La claie est encore chargée.' : 'Une fournée est encore dedans.') : this.dismantle(hearth, -1)) };
    const s = this.camp.shelterNear(this.eye.x, this.eye.z, 2.8);
    if (!s || s.theirs) return null;
    const i = this.camp.aimed(s, this.eye, this.forward), name = (s.parts?.[i]?.matter ?? s.matter).name;
    return { label: `Démonter : ${name}`, motion: 'prendre', run: () => this.dismantle(s, i) };
  }

  private ownGesture(): Gesture | null {
    const m = this.held;
    if (!m) return null;
    const uses = usesOf(m);
    const ashore = !this.player.aboard && !this.player.perched;

    if (m.plan === 'canne') {
      if (this.line?.phase === 'combat') return { label: this.line.running ? 'Laisse filer' : this.line.tension > 0.8 ? 'Doucement' : 'Tiens, ramène', run: () => {} };
      if (this.line) return { label: this.line.phase === 'prise' ? 'Ferrer !' : 'Ramener la ligne', motion: 'ferrer', run: () => this.strike() };
      const water = this.waterAhead();
      return water && { label: 'Lancer la ligne', motion: 'ligne', run: () => this.castLine(...water) };
    }

    if (m.plan === 'longuevue') return { label: this.spying ? 'Baisser la longue-vue' : 'Regarder au loin', run: () => void (this.spying = !this.spying) };
    if (m.plan === 'pelle' && ashore) return this.digGesture();

    // Ce qui doit être bâti n'est pas une arme : un crabe de passage ne doit pas voler le geste.
    const bite = familyOf(m) === 'camp' ? 0 : Math.max(uses.trancher, uses.frapper * 0.6), keen = keenness(m);
    const prey = this.animals.within(this.eye, this.forward, m.plan === 'lance' ? 2.8 : 1.9);
    const tend = ashore ? this.herdGesture(m) : null;
    if (tend) return tend;
    if (prey && bite > ABLE) return { label: `Frapper ${prey.kind.name}`, motion: m.plan === 'lance' || m.plan === 'couteau' ? 'piquer' : 'frapper', run: () => {
      this.wound(prey, bite * keen * 1.3);
      this.blunt(m, 0.5);
    } };

    const kiln = ashore ? this.kilnGesture(m) : null;
    if (kiln) return kiln;
    const fire = this.effects.fireNear(this.eye, 2.6);
    if (fire) {
      const cooked = cook(m);
      if (cooked) return { label: m.plan ? 'Réchauffer' : 'Cuire', motion: 'poser', again: this.bag.count(m.key), run: () => this.roast(m, cooked) };
      if (!m.plan && m.props.inflammabilite > 0.3) {
        return { label: 'Nourrir le feu', motion: 'poser', again: this.bag.count(m.key), run: () => this.spend(m) && this.effects.feed(fire, burnTime(m) * (1 + 0.5 * this.skill('feu')) * this.shielded(fire.mesh.position.x, fire.mesh.position.z)) };
      }
    }
    const log = bite > ABLE ? this.world.arrivals.fallen(this.eye, this.forward) : null;
    if (log) return { label: `Débiter le tronc (${log.left})`, motion: 'frapper', again: true, run: () => this.hew(log, bite * keen * (EDGE[m.plan ?? ''] ?? 1)) && this.blunt(m) };
    const tree = this.world.forest.at(this.eye, this.forward);
    if (tree >= 0 && bite > ABLE) return { label: 'Entailler l’arbre', motion: 'frapper', again: true, run: () => this.chop(tree, bite * keen * (EDGE[m.plan ?? ''] ?? 1)) && this.blunt(m) };
    const stone = ashore && wearOf(m).dull ? this.whetstone() : null;
    if (stone) return { label: `Affûter : ${m.name}`, motion: 'affuter', run: () => this.hone(m, stone === 'etabli') };

    if (ashore) {
      const reaping = this.reapGesture(m);
      if (reaping) return reaping;
      const field = this.fieldGesture(m);
      if (field) return field;
      if (m.plan === 'conduite') return { label: 'Poser la conduite', motion: 'poser', again: this.bag.count(m.key), run: () => this.layPipe(m) };
      if (m.plan === 'roue') return { label: 'Dresser la roue', motion: 'poser', run: () => this.raiseWheel(m) };
      // Au bord du radeau, une pièce qui lui irait s'y fixe d'abord.
      const rig = fitsRaft(m) && formsOf(m).length && raftSpot(this.raft.parts, m) !== null && Math.hypot(this.raft.group.position.x - this.eye.x, this.raft.group.position.z - this.eye.z) < 4 ? this.raftGesture(m) : null;
      if (rig) return rig;
      const work = this.workGesture(m);
      if (work) return work;
      if (m.plan === 'nasse') return { label: 'Poser la nasse', motion: 'poser', run: () => this.setTrap(m) };
      if (m.plan === 'ponton') return { label: 'Bâtir : Ponton', motion: 'poser', run: () => this.moor(m) };
      if (m.plan === 'foyer' || m.plan === 'four' || m.plan === 'fumoir' || m.plan === 'coffre' || m.plan === 'grenier' || m.plan === 'atelier' || m.plan === 'puits' || m.plan === 'citerne' || m.plan === 'enclos' || m.plan === 'reverbere') return { label: `Bâtir : ${m.name}`, motion: 'poser', run: () => this.build(m) };
    }
    const rig = this.player.perched ? null : this.raftGesture(m);
    if (rig) return rig;
    const drink = this.drinkGesture(m);
    if (drink) return drink;
    if (m.plan ? portionsOf(m) > 0 : uses.nourrir > ABLE && uses.nourrir >= uses.bruler) return { label: 'Manger', motion: 'manger', run: () => this.eat(m, portionsOf(m)) };
    if (ashore && (m.plan === 'torche' || (m.plan === 'fanal' && this.oil > 0))) return { label: 'Allumer un feu', motion: 'poser', run: () => this.light(this.bag.list().map((s) => s.matter).find((k) => !k.plan && usesOf(k).bruler > 0.35) ?? null, true) };
    if (ashore && uses.bruler > 0.35 && !m.plan) return { label: 'Allumer un feu', motion: 'poser', run: () => this.light(m, false) };
    if (m.plan === 'lance') return { label: 'Lancer', motion: 'darder', run: () => this.hurl(this.blunt(m), 1.1 * keen, 14) };
    if (m.props.durete >= 0.65 && !m.plan) return { label: 'Lancer', motion: 'lancer', run: () => this.hurl(m, 0.5, 11) };
    return null;
  }

  /** Une pièce de radeau en main : la fixer, ou dire où et pourquoi pas ici. */
  private raftGesture(m: Matter): Gesture | null {
    const { raft } = this, { x, z } = this.player.position, made = isRaftPart(m), { aboard } = this.player;
    if (!fitsRaft(m) || (aboard && !made)) return null;
    const { the, a } = CRAFTS[raft.state.kind];
    if (isHull(m)) {
      const near = Math.hypot(raft.group.position.x - this.eye.x, raft.group.position.z - this.eye.z) < 5;
      if (raft.exists && raftSpot(raft.parts, m) === null) return near ? { label: 'Mettre à l’eau', run: () => this.toast(`C’est déjà ce qui flotte : ${the}.`) } : null;
      if (raft.exists && near) return { label: `Remplacer ${the}`, motion: 'poser', run: () => this.refloat(m) };
      if (raft.exists) return { label: `Où est ${the} ?`, run: () => this.toast(`Elle prendra la place de ce qui flotte déjà, pièce pour pièce : à ${Math.round(Math.hypot(raft.group.position.x - this.eye.x, raft.group.position.z - this.eye.z) / 0.7)} pas, ${this.bearing(raft.group.position.x, raft.group.position.z)}.`) };
      return heightAt(x, z) < 0.6 ? { label: 'Mettre à l’eau', motion: 'poser', run: () => this.refloat(m) } : { label: 'Mettre à l’eau', run: () => this.toast('Il faut la porter au bord de la plage.') };
    }
    if (!raft.exists) {
      if (!made) return null;
      if (!isFloat(m)) return { label: 'Fixer au radeau', run: () => this.toast('Il faut d’abord un radeau : des flotteurs, au bord de l’eau.') };
      return heightAt(x, z) < 0.4
        ? { label: 'Mettre à l’eau', motion: 'poser', run: () => this.extendRaft(m) }
        : { label: 'Mettre à l’eau', run: () => this.toast('Il faut l’apporter au bord de la plage.') };
    }
    const dx = raft.group.position.x - this.eye.x, dz = raft.group.position.z - this.eye.z, away = Math.hypot(dx, dz);
    if (away < 4) {
      const spot = raftSpot(raft.parts, m);
      if (spot !== null) return { label: spot >= 0 && isFloat(m) && isFloat(raft.parts[spot]) ? 'Remplacer un flotteur' : `Fixer ${a}`, motion: 'poser', run: () => this.extendRaft(m) };
      return made ? { label: `Fixer ${a}`, run: () => this.toast(isFloat(m) && !CRAFTS[raft.state.kind].floats ? 'Il tient tout seul sur l’eau.' : isFloat(m) && raft.state.kind === 'pirogue' ? 'Un seul bras posé sur l’eau suffit.' : isFloat(m) ? 'Cinq flotteurs, côte à côte : il n’y a plus de place. Un flotteur creux remplacerait un plein.' : 'Il en porte déjà assez.') } : null;
    }
    // Trop loin pour le voir : on dit de quel côté il attend.
    return made ? { label: `Où est ${the} ?`, run: () => {
      this.toast(`Cela se fixe ${a}, qui attend au bord de l’eau : à ${Math.round(away / 0.7)} pas, ${this.bearing(raft.group.position.x, raft.group.position.z)}.`);
    } } : null;
  }

  /** Le foyer protège les flammes du vent. */
  private shielded(x: number, z: number): number {
    return this.camp.hearthNear(x, z, 1) ? HEARTH : 1;
  }

  /** Améliorer l'abri voisin, sinon en commencer un avec ce qu'on tient. */
  private workGesture(m: Matter): Gesture | null {
    const slot = slotOf(m), kind = kindOf(m), { plan } = this;
    if (!slot && !kind && !plan) return null;
    const near = this.camp.shelterNear(this.eye.x, this.eye.z, 3.4);
    if (plan && !plan.fresh && !plan.why) return this.layGesture(plan);
    if (near && slot) {
      const at = placeFor(near.matter, near.parts ?? [], m, this.camp.faced(near, this.eye, this.forward)), covered = this.camp.state(near).roof > 0;
      const label = { litiere: 'Étendre la litière', porte: 'Pendre la porte', toit: covered ? 'Changer le toit' : 'Poser le toit', mur: at && at.index >= 0 ? 'Remplacer une claie' : 'Fermer un côté' }[slot];
      if (at) return { label, motion: 'poser', run: () => this.improve(near, m) };
      if (plan && !plan.why) return this.layGesture(plan);
      const why = slot === 'toit' ? 'Celui-ci n’apporterait rien de plus.' : slot === 'porte' && kindOf(near.matter) !== 'cabane' ? 'Rien ici ne porterait une porte. Il faudrait une cabane.' : 'Il n’y a plus de place pour cela ici.';
      return { label, run: () => this.toast(why) };
    }
    if (plan && (!plan.why || !plan.fresh || kind !== 'roche')) return this.layGesture(plan);
    if (kind) return { label: kind === 'roche' ? 'Adosser au rocher' : `Bâtir : ${m.name}`, motion: 'poser', run: () => this.build(m) };
    return { label: slot === 'litiere' ? 'Étendre la litière' : 'Dresser', run: () => this.toast(slot === 'porte' ? 'Une porte se pend à une cabane.' : 'Il faut d’abord un abri où la mettre : un toit contre un rocher, une tente ou une ossature.') };
  }

  /** Poser une pièce de construction, là où l'aperçu la montre. */
  private layGesture(plan: Plan): Gesture {
    const { frame, place, matter: m, why } = plan, name = FORM_NAMES[place.form];
    this.laying = true;
    if (why) return { label: `Poser : ${name}`, run: () => this.toast(why) };
    return { label: plan.fresh ? `Bâtir : ${name}` : plan.swaps ? `Changer : ${name}` : `Poser : ${name}`, motion: 'poser', again: plan.fresh || plan.swaps ? undefined : this.bag.count(m.key), run: () => {
      if (!this.spend(m)) return;
      const old = this.camp.join(frame, { ...place, matter: m });
      if (old) this.receive(old);
      this.builder.stir();
      this.sound.play('batir');
      this.effects.particles.burst('poussiere', new THREE.Vector3(...heart(frame, place)), 5);
      if (plan.fresh) this.diary.note(this.climate.days, 'bati', 'Construction');
      this.discover('batir');
      if (place.form === 'sol' && place.k >= 1) this.discover('etage');
      if (!this.known.has('logis') && frame.homely()) this.discover('logis');
      this.saveState();
    } };
  }
  /** Ce qui empêche de bâtir entre deux points du sol. `top` : ce qui est plus bas passe dessous. */
  private blocked(ax: number, az: number, bx: number, bz: number, wide: number, top: number): string | null {
    const steps = 4, across = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / across, nz = (bx - ax) / across, small = wide < 0.5;
    for (let i = 0; i <= steps; i++) {
      const x = ax + ((bx - ax) * i) / steps, z = az + ((bz - az) * i) / steps, h = heightAt(x, z);
      if (h < 0.6 && Number.isFinite(top) && this.camp.framed(x, z) === false && h < seaAt(x, z) + 0.45) return 'Trop près de l’eau : la marée l’emporterait.';
      if (isle.id === 'grande' && Math.hypot(x - HEARTHSIDE.x, z - HEARTHSIDE.z) < 9) return 'Pas ici : c’est leur place.';
      if (this.world.forest.near(x, z, small ? 0.12 : 0.55)) return 'Un arbre gêne.';
      if (!Number.isFinite(top)) continue;
      for (const s of small ? [0] : [-0.8, 0, 0.8]) {
        const px = x + nx * s, pz = z + nz * s, g = heightAt(px, pz);
        if (this.items.groundAt(px, pz, Math.max(1, top - g + 0.6)) > Math.max(top, g + 0.3)) return 'Un rocher gêne.';
      }
      if (this.camp.built.some((s) => !s.frame && s.y === undefined && Math.hypot(s.x - x, s.z - z) < (kindOf(s.matter) ? 2.1 : s.matter.plan === 'enclos' ? PEN.r + 0.3 : small ? 0.5 : 1.3))) return 'Un ouvrage est déjà là.';
    }
    return null;
  }
  private reform(): void {
    if (!this.laying || !this.held || this.builder.choices(this.held) < 2) return;
    this.builder.next(this.held);
    this.sound.play('prendre');
  }
  private spin(): void {
    if (this.laying) this.builder.turn();
  }
  /** Tient à jour la pièce visée, son aperçu et ses deux boutons. */
  private envision(dt: number): void {
    const m = this.held, able = !!m && this.started && !this.gone && !this.bench.open && !this.player.aboard && !this.player.perched && this.player.depth < 0.6;
    this.plan = able ? this.builder.plan(m, this.eye, this.forward, this.player.feet, dt) : null;
  }
  private outline(): void {
    const { held } = this, plan = this.laying ? this.plan : null;
    // Rien où l'accrocher : le bouton le dira, il n'y a rien à montrer.
    this.camp.preview(plan && !(plan.fresh && plan.why) ? { frame: plan.frame, piece: { ...plan.place, matter: plan.matter }, ok: !plan.why } : null);
    this.formButton.hidden = !plan || !held || this.builder.choices(held) < 2;
    this.turnButton.hidden = !plan || !held || !this.builder.turnable(held);
  }

  private improve(s: Structure, m: Matter): void {
    if (!this.spend(m)) return;
    const old = this.camp.fit(s, m, this.camp.faced(s, this.eye, this.forward));
    if (old) this.receive(old);
    this.sound.play('batir');
    this.toast(advice(s.matter, s.parts ?? []));
    if (kindOf(s.matter) === 'cabane' && this.camp.state(s).whole) this.discover('cabane');
    this.saveState();
  }

  /** Rend les pièces une à une : on ne perd rien à s'être trompé. */
  private dismantle(s: Structure, index: number): void {
    if (s.theirs) return this.toast('Quelqu’un vit ici. Tu laisses cela où c’est.');
    const back = this.camp.undo(s, index);
    this.receive(back);
    this.sound.play('batir');
    this.announce(`+ 1 ${back.name}`);
    this.saveState();
  }

  /** Paroi assez haute devant soi pour y adosser un toit : milieu de l'abri, et hauteur d'appui. */
  private wallAhead(): { x: number; z: number; high: number } | null {
    const side = [this.forward.z, -this.forward.x].map((v) => (v * 0.8) / (Math.hypot(this.forward.x, this.forward.z) || 1));
    for (let d = 0.8; d < 4; d += 0.2) {
      const [x, z] = this.ahead(d), [cx, cz] = this.ahead(d - 0.95), ground = heightAt(cx, cz);
      const top = this.items.groundAt(x, z, 5) - ground;
      if (top < 1.75) continue;
      if (this.items.groundAt(cx, cz) > ground + 0.35) return null;
      // Assez large pour que les deux bouts du toit y reposent.
      if ([-1, 1].some((s) => this.items.groundAt(x + side[0] * s, z + side[1] * s, 5) - ground < 1.1)) continue;
      return { x: cx, z: cz, high: Math.min(2.3, top) };
    }
    return null;
  }

  /** Un abri qui tient seul demande un sol dégagé. */
  private roomAt(x: number, z: number): boolean {
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const px = x + i * 0.75, pz = z + j * 0.75;
      if (this.items.groundAt(px, pz, 2.5) > heightAt(px, pz) + 0.35) return false;
    }
    return !this.world.forest.near(x, z, 1.6);
  }

  private build(m: Matter): void {
    const kind = kindOf(m), wall = kind === 'roche' ? this.wallAhead() : null, big = m.plan === 'grenier' || m.plan === 'atelier' || m.plan === 'puits' || m.plan === 'citerne' || m.plan === 'enclos', pen = m.plan === 'enclos';
    if (kind === 'roche' && !wall) return this.toast('Il lui faut un appui. Approche-toi d’un rocher plus haut que toi.');
    const [x, z] = wall ? [wall.x, wall.z] : this.ahead(kind ? 2.6 : m.plan === 'coffre' ? 1.3 : pen ? PEN.r + 1.1 : big ? 2.1 : 1.7);
    const y = kind ? null : this.camp.shelfAt(x, z, this.player.feet), inside = y !== null || this.camp.framed(x, z);
    if (inside && !['coffre', 'atelier', ...(y === null ? ['foyer', 'four', 'fumoir'] : [])].includes(m.plan ?? '')) return this.toast(y === null ? 'Pas dans la maison.' : 'Pas sur un plancher : il lui faut la terre.');
    if (y === null && heightAt(x, z) < 0.6) return this.toast('Trop près de l’eau : la marée l’emporterait.');
    if (y === null && slopeAt(x, z) > 0.45) return this.toast('Le sol est trop pentu ici.');
    if (m.plan === 'puits' && heightAt(x, z) < 1.4) return this.toast('Trop près de la mer : l’eau y serait salée.');
    if (m.plan === 'puits' && heightAt(x, z) > 9) return this.toast('L’eau est loin dessous, ici. Il faut creuser plus bas.');
    if (big && isle.id === 'grande' && Math.hypot(x - HEARTHSIDE.x, z - HEARTHSIDE.z) < 9) return this.toast('Pas ici : c’est leur place.');
    if (big && (this.world.forest.near(x, z, pen ? PEN.r : 1.2) || (pen && [0, 1, 2, 3, 4, 5].some((k) => this.items.groundAt(x + Math.sin(k * 1.05) * 2, z + Math.cos(k * 1.05) * 2) > heightAt(x + Math.sin(k * 1.05) * 2, z + Math.cos(k * 1.05) * 2) + 0.3)) || this.camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < (kindOf(s.matter) ? 3 : isPipe(s) ? 1 : 2.2) + (pen ? 1.6 : 0) + (s.matter.plan === 'enclos' ? 1.3 : 0)))) return this.toast('Pas assez de place : quelque chose gêne déjà.');
    if (m.plan === 'grenier' && this.camp.built.some((s) => s.matter.plan === 'grenier')) return this.toast('Il y en a déjà un, et tout le monde sait où il est.');
    if (kind && kind !== 'roche' && !this.roomAt(x, z)) return this.toast('Pas assez de place : un rocher ou un arbre gêne.');
    if (big || m.plan === 'reverbere' ? false : kind ? this.camp.shelterNear(x, z, 3.4) : m.plan === 'coffre' ? this.camp.chestNear(new THREE.Vector3(x, 0, z), 0.95) : this.camp.hearthNear(x, z, 2.5)) return this.toast('Il y en a déjà un ici.');
    if (!this.spend(m)) return;
    this.sound.play('batir');
    // Déjà sous le futur toit : l'entrée regarde quand même vers l'extérieur.
    const yaw = wall ? Math.atan2(-this.forward.x, -this.forward.z) : Math.atan2(this.eye.x - x, this.eye.z - z);
    const s: Structure = { matter: m, x, z, yaw, ...(wall && { high: wall.high }), ...(y !== null && { y }) };
    this.camp.place(s);
    this.diary.note(this.climate.days, 'bati', m.name);
    if (wall) this.discover('roche');
    if (kind) this.toast(advice(m, []));
    else if (m.plan === 'four') this.toast('La gueule te regarde. Allume un feu dedans, et la voûte gardera la chaleur.');
    else if (m.plan === 'fumoir') this.toast('Le toit retiendra la fumée. Allume un feu dessous, puis suspends ce qui se mange.');
    else if (m.plan === 'grenier') this.toast(isle.id === 'grande' ? 'Il tient. Ce que l’on bâtira autour ne sera plus tout à fait un campement.' : 'Il tient. Mais personne, ici, ne viendra y manger avec toi.');
    else if (m.plan === 'citerne') this.toast('La nappe se creuse entre les perches. La prochaine averse fera le reste, ou un pot versé dedans.');
    else if (pen) this.toast('Les panneaux se tiennent. Reste à trouver qui voudra bien y vivre.');
    else if (m.plan === 'reverbere') this.toast('La lanterne se balance au bout du bras. Elle attend la nuit.');
    else if (m.plan === 'puits') this.toast('La pierre sue, puis l’eau monte, noire et douce. Tends-lui un pot.');
    else if (m.plan === 'atelier') this.toast('Le plateau sonne plein. Le bruit d’un outil porterait loin, d’ici.');
    this.saveState();
  }

  /** Une conduite part d'une eau en hauteur, ou du bout de la précédente, dans la direction du regard. */
  private layPipe(m: Matter): void {
    const { built } = this.camp;
    let tap = tapNear(built, this.eye.x, this.eye.z, 4.4, heightAt, seaAt);
    if (!tap) return this.toast('Elle part d’une eau en hauteur, ou du bout d’une autre conduite. Approche-toi de l’une ou de l’autre.');
    const flat = Math.hypot(this.forward.x, this.forward.z) || 1, dx = this.forward.x / flat, dz = this.forward.z / flat;
    let laid: ReturnType<typeof lay>;
    for (;;) {
      const at: { x: number; z: number; level: number } = tap!, head: Structure | undefined = built.find((s) => s.x === at.x && s.z === at.z), wheel = head?.matter.plan === 'roue';
      const from: typeof at = wheel ? { ...at, x: at.x + Math.sin(head!.yaw) * 1.24, z: at.z + Math.cos(head!.yaw) * 1.24 } : at;
      const next: ReturnType<typeof lay> = (laid = lay(from, dx, dz, head && !wheel ? 0.9 : 0, heightAt));
      // Déjà posée là : on continue la file, jusqu'où le regard porte encore.
      const same: Structure | undefined = typeof next === 'string' ? undefined : built.find((s) => isPipe(s) && s.flow && Math.hypot(s.x - next.x, s.z - next.z) < 1.2);
      if (!same) break;
      const [x, z] = endOf(same);
      if (Math.hypot(x - this.eye.x, z - this.eye.z) > 9) return this.toast('Avance jusqu’au bout de la file pour la continuer.');
      tap = { x, z, level: same.flow![1] };
    }
    if (laid === 'monte') return this.toast('L’eau ne remonte pas. Cherche une ligne qui descende, ou une prise plus haute.');
    if (laid === 'haut') return this.toast('Le sol se dérobe : aucune fourche ne monterait jusque-là.');
    const blocked = [-0.4, -0.15, 0.1, 0.35, 0.5].some((k) => {
      const x = laid.x + dx * PIPE.long * k, z = laid.z + dz * PIPE.long * k;
      return this.world.forest.near(x, z, 0.12) || this.items.groundAt(x, z) > laid.flow[1] + 0.05 || built.some((s) => kindOf(s.matter) && Math.hypot(s.x - x, s.z - z) < 1.5);
    });
    if (blocked) return this.toast('Quelque chose barre le passage. Vise un peu à côté.');
    if (!this.spend(m)) return;
    this.sound.play('batir');
    const s: Structure = { matter: m, ...laid };
    this.camp.place(s);
    this.camp.settleWater();
    const wet = this.camp.wet(s), [ex, ez] = endOf(s), field = built.some((p) => p.crop && this.camp.irrigated(p));
    if (wet && field && !this.known.has('irrigation')) this.discover('irrigation');
    else this.announce(!wet ? 'Rien n’y coule encore' : field ? 'L’eau atteint le champ' : 'L’eau court jusqu’au bout');
    if (wet) this.effects.particles.burst('embrun', new THREE.Vector3(ex, laid.flow[1], ez), 8);
    this.saveState();
  }

  /** La roue se dresse dans le courant, sa rigole tournée vers la berge où l'on est. */
  private raiseWheel(m: Matter): void {
    for (let d = 0.6; d < 5.4; d += 0.2) {
      const [x, z] = this.ahead(d);
      if (!freshAt(x, z) || heightAt(x, z) > seaAt(x, z) - 0.3) continue;
      if (seaAt(x, z) - heightAt(x, z) > 1.6) break;
      if (this.camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < (s.matter.plan === 'roue' ? 5 : 2.2))) return this.toast('Pas assez de place : quelque chose gêne déjà.');
      if (!this.spend(m)) return;
      this.sound.play('batir');
      this.effects.particles.burst('embrun', new THREE.Vector3(x, seaAt(x, z) + 0.1, z), 22);
      this.camp.place({ matter: m, x, z, yaw: Math.atan2(this.eye.x - x, this.eye.z - z) });
      this.diary.note(this.climate.days, 'bati', m.name);
      this.toast(`Elle grince, hésite, et part. L’eau tombe dans la rigole, à ${Math.round(HEAD.roue)} mètres au-dessus du courant.`);
      return this.saveState();
    }
    this.toast(isle.id === 'grande' ? 'Il lui faut le courant de la rivière, assez profond pour mouiller ses godets. Mets-toi au bord, face à l’eau.' : 'Il lui faut une rivière. Ici, rien ne la pousserait.');
  }

  /** Un ponton part du bord, droit devant, et doit finir en eau profonde. */
  private moor(m: Matter): void {
    const flat = Math.hypot(this.forward.x, this.forward.z) || 1, [fx, fz] = [this.forward.x / flat, this.forward.z / flat], h = (d: number) => heightAt(this.eye.x + fx * d, this.eye.z + fz * d);
    let edge = -1.5;
    while (edge < 5 && h(edge) > 0.22) edge += 0.1;
    // Sur une grève trop douce, on part d'un peu plus bas.
    while (h(edge) > 0.06 && h(edge + JETTY.long) > -0.6) edge += 0.1;
    if (edge >= 5) return this.toast('L’eau est trop loin. Mets-toi sur le bord, face au large.');
    const [x, z] = [this.eye.x + fx * edge, this.eye.z + fz * edge], end = h(edge + JETTY.long);
    if (h(edge - JETTY.ramp) < 0.04) return this.toast('Recule d’un pas : il lui faut le pied au sec.');
    if (end > -0.6) return this.toast('Le bout tomberait en eau trop basse. Cherche une rive plus franche.');
    if (end < -4) return this.toast('Le fond se dérobe : les perches ne le toucheraient pas.');
    if ([0, 2, 4, 6].some((d) => this.items.groundAt(x + fx * d, z + fz * d) > heightAt(x + fx * d, z + fz * d) + 0.2)) return this.toast('Un rocher gêne, juste sous la surface.');
    if (this.camp.near('ponton', new THREE.Vector3(x, 0, z), 8)) return this.toast('Il y en a déjà un tout près.');
    if (!this.spend(m)) return;
    this.sound.play('batir');
    this.effects.particles.burst('embrun', new THREE.Vector3(x + fx * 3, 0.1, z + fz * 3), 22);
    this.camp.place({ matter: m, x, z, yaw: Math.atan2(fx, fz) });
    this.toast('Les perches mordent la vase, et ne bougent plus. L’eau passe dessous.');
    this.saveState();
  }

  private wound(a: Animal, damage: number): void {
    this.sound.play('frapper');
    // Le coup est parti pendant qu'elle fuyait, ou elle est déjà tombée.
    if (a.gone > 0) return;
    if (a.kind.spared) {
      this.animals.hurt(a, 0);
      if (!a.kind.placid) return;
      this.sound.play('carapace');
      return this.toast('La carapace a sonné. Elle n’a pas même tourné la tête.');
    }
    const unseen = surprise(this.stalking, a.alert, a.state === 'fuite' || a.state === 'charge');
    if (unseen > 1) this.toast('Rien vu venir.');
    if (this.animals.hurt(a, damage * unseen)) {
      this.wild.took(a.species, this.climate.days);
      this.later(FALL, () => this.carve(a));
    }
  }

  /** Ce que laisse une bête abattue. */
  private carve(a: Animal): void {
    this.quarter(a.species, a.object.position.x, a.object.position.z, a.doe);
  }
  private quarter(species: Animal['species'], x: number, z: number, doe = false): void {
    const blade = this.bag.list().some((s) => s.matter.plan === 'couteau' || usesOf(s.matter).trancher >= 0.4), all = spoils(species, blade).filter((id) => !doe || id !== 'corne');
    this.beasts.take(species);
    // Tombée à l'eau, elle flotte : on la retrouve au bord.
    all.forEach((id, i) => {
      const r = i && 0.22 + 0.055 * i, at = i * 2.4;
      this.items.drop(BASES[id], x + Math.sin(at) * r, z + Math.cos(at) * r);
    });
    if (wasted(species, blade)) return this.toast('Sans lame, tu n’en sauves qu’une part.');
    if (all.includes('peau')) this.discover('depouille');
  }

  private roast(raw: Matter, cooked: Matter): void {
    if (!this.spend(raw)) return;
    this.sound.play('cuire');
    this.gain(cooked);
    // Tant qu'il en reste à cuire, c'est le cru que l'on garde en main.
    if (!this.bag.count(raw.key)) this.hold(cooked);
    this.discover('cuisson');
  }

  private hurl(m: Matter, damage: number, speed: number): void {
    if (!this.spend(m)) return;
    this.sound.play('lancer');
    const from = this.eye.clone().addScaledVector(this.forward, 0.6), velocity = this.forward.clone().multiplyScalar(speed);
    from.y -= 0.12;
    velocity.y += 1.4;
    this.toss(m, from, velocity, damage);
  }

  /** Lâche un objet dans l'air : la suite ne dépend que de son poids, du vent, de l'eau et de ce qu'il heurte. */
  private toss(m: Matter, from: THREE.Vector3, velocity: THREE.Vector3, damage = 0): THREE.Object3D {
    const object = this.items.mesh(m);
    object.position.copy(from);
    object.rotation.y = Math.atan2(velocity.x, velocity.z);
    this.effects.group.add(object);
    this.thrown.push({ matter: m, body: bodyOf(m), wet: 0, knocked: false, object, velocity, damage, spent: !damage, rest: 0, age: 0 });
    return object;
  }

  /** Le ressac ramène ce qui tombe loin du bord. */
  private ashore(x: number, z: number, deep = 0.05): [number, number] {
    for (let k = 0; k < 300 && this.items.groundAt(x, z) < deep; k++) {
      const r = Math.hypot(x, z);
      x -= (x / r) * 0.5;
      z -= (z / r) * 0.5;
    }
    return [x, z];
  }

  /** Ce que le vent détache : feuilles de la jungle sous la rafale, sable sec qui court sur la plage. */
  private scatter(dt: number): void {
    const { x, z } = this.eye, a = Math.random() * 6.283, d = 2 + Math.random() * 9, at = new THREE.Vector3(x + Math.sin(a) * d, 0, z + Math.cos(a) * d);
    const h = heightAt(at.x, at.z), blow = wind.force * wind.gust(at.x, at.z), roll = Math.random() / dt;
    if (jungle(at.x, at.z, h) > 0.25) {
      const { rousse } = yearAt(this.climate.days);
      // À la saison rousse, elles tombent même sans vent.
      if (roll < (blow - 0.45) * 5 + rousse * 2.2) this.effects.particles.burst(Math.random() < rousse ? 'rousse' : 'feuille', at.setY(h + 3 + Math.random() * 2.5), 1);
    } else if (h > 0.35 && h < 2.2 && this.climate.soaked < 0.3 && roll < (blow - 1) * 22) {
      this.effects.particles.burst('sable', at.setY(h + 0.05), 1, new THREE.Vector3(wind.x, 0, wind.z).multiplyScalar(2.5));
    }
  }

  /** Un objet lancé tombe, cogne, rebondit, roule et s'arrête : sol, rochers, troncs et ouvrages l'arrêtent. */
  private fly(dt: number, now: number): void {
    const STEP = 0.008, BALL = 0.08;
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const t = this.thrown[i], p = t.object.position, v = t.velocity, { body } = t, { spring, rub, long } = body, steps = Math.max(1, Math.ceil(dt / STEP)), h = dt / steps;
      const knock = (n: Vec, deep: number, grip: number) => {
        p.x += n[0] * deep;
        p.y += n[1] * deep;
        p.z += n[2] * deep;
        const force = -(v.x * n[0] + v.y * n[1] + v.z * n[2]), at = v.toArray() as Vec;
        bounce(at, n, spring, grip);
        v.fromArray(at);
        t.knocked = true;
        if (force > 2.5) this.sound.play('frapper');
      };
      t.age += dt;
      let landed = false;
      const solids = this.camp.around(p.x, p.z, 1 + v.length() * dt);
      const bed = heightAt(p.x, p.z), level = seaAt(p.x, p.z), air = wind.at(p.x, p.z, p.y - bed, jungle(p.x, p.z, bed));
      // L'eau : sa surface ici, et le sens où le fond remonte.
      const afloat = bed < level - 0.05, sea = afloat ? this.world.sea(p.x, p.z) : -9;
      const gx = afloat ? heightAt(p.x + 1.5, p.z) - heightAt(p.x - 1.5, p.z) : 0, gz = afloat ? heightAt(p.x, p.z + 1.5) - heightAt(p.x, p.z - 1.5) : 0, slope = Math.hypot(gx, gz);
      const up: [number, number] = slope > 0.02 ? [gx / slope, gz / slope] : [-p.x / (Math.hypot(p.x, p.z) || 1), -p.z / (Math.hypot(p.x, p.z) || 1)];
      const wet = p.y < sea + 0.06;
      if (wet) {
        if (!t.wet && v.length() > 1) {
          this.sound.play('plouf');
          this.effects.particles.burst('embrun', p.clone().setY(sea + 0.05), Math.round(4 + Math.min(10, v.length())));
        }
        t.wet += dt;
        t.spent = true;
      }
      for (let k = 0; k < steps && !landed; k++) {
        const at = v.toArray() as Vec;
        if (wet) {
          const spot = p.toArray() as Vec;
          swim(spot, at, body, sea, up, air, h);
          p.fromArray(spot);
          v.fromArray(at);
        } else {
          fall(at, body, air, h);
          v.fromArray(at);
          p.addScaledVector(v, h);
        }
        if (!t.spent) {
          const prey = this.animals.hitBy(p), mate = !prey && !!this.world.settlers?.hitBy(p), struck = !prey && !mate && !!this.world.folk?.hitBy(p);
          if (prey) this.wound(prey, t.damage);
          if (struck) this.toast('Ils reculent tous ensemble. Il faudra du temps.');
          if (mate) this.toast('Les gestes s’arrêtent, d’un coup. On te regarde.');
          if (prey || struck || mate) {
            t.spent = true;
            v.multiplyScalar(-0.12);
          }
        }
        const ground = heightAt(p.x, p.z), deck = this.items.groundAt(p.x, p.z, 1.6, p.y) - ground;
        if (p.y - BALL < ground) {
          const e = 0.15, n = new THREE.Vector3(heightAt(p.x - e, p.z) - heightAt(p.x + e, p.z), e * 2, heightAt(p.x, p.z - e) - heightAt(p.x, p.z + e)).normalize();
          knock(n.toArray() as Vec, (ground + BALL - p.y) * n.y, Math.hypot(v.x, v.z) < 1 ? 0.3 : rub);
        }
        // Le pont de l'épave n'est pas un rocher : on le sonde par le dessus.
        if (deck > 0.3 && p.y > ground + deck - 0.3 && p.y - BALL < ground + deck) knock([0, 1, 0], ground + deck + BALL - p.y, 0.3);
        const rock = this.items.rockTouch(p, BALL);
        if (rock) knock(rock.n.toArray() as Vec, rock.deep, rub);
        const trunk = this.world.forest.trunkAt(p.x, p.z, BALL);
        if (trunk && p.y < trunk.y + trunk.high) {
          const dx = p.x - trunk.x, dz = p.z - trunk.z, d = Math.hypot(dx, dz) || 1;
          knock([dx / d, 0, dz / d], trunk.radius + BALL - d, rub);
        }
        for (const s of solids) {
          const { gap, n } = touch([p.x, p.y, p.z], s);
          // Rien ne s'arrête sur un toit ni sur un coffre : tout y glisse.
          if (gap < BALL) knock(n, BALL - gap, n[1] > 0.2 ? 0 : rub);
        }
      }
      const speed = v.length();
      // Ce qui flotte ne se pose qu'une fois échoué.
      const adrift = wet && body.floats && bed < level - 0.12;
      t.rest = speed < 0.45 && !adrift ? t.rest + dt : 0;
      const lie = Math.min(1, t.rest / 0.25);
      if (long && speed > 2 && !t.spent) t.object.rotation.set(0, Math.atan2(v.x, v.z) - Math.PI / 2, Math.atan2(v.y, Math.hypot(v.x, v.z)), 'YXZ');
      else if (!t.knocked && !wet) {
        // En chute, il tourne sur lui-même, d'autant plus vite qu'il est léger.
        t.object.rotation.x += dt * (2 + 3 / (1 + t.matter.mass));
        t.object.rotation.z += dt * 1.7;
      } else if (adrift) {
        t.object.rotation.x = 0.16 * Math.sin(now * 1.7 + i);
        t.object.rotation.z = 0.12 * Math.sin(now * 1.3 + i * 2);
        t.object.rotation.y += dt * 0.25;
      } else if (long || lie || wet) {
        t.object.rotation.z = wrap(t.object.rotation.z) * Math.exp(-dt * 14);
        t.object.rotation.x = wrap(t.object.rotation.x) * Math.exp(-dt * 14);
      } else t.object.rotation.x += dt * Math.min(9, speed * 3);
      // À portée de main, il attend qu'on le reprenne.
      const near = adrift && t.wet > 1 && bed > level - 1.05 && Math.hypot(p.x - this.eye.x, p.z - this.eye.z) < 2;
      if (near || t.rest > 0.35 || (t.wet ? t.wet > 30 : t.age > 9)) landed = true;
      if (!landed) continue;
      this.effects.group.remove(t.object);
      this.thrown.splice(i, 1);
      // En eau peu profonde, on le reprend là où il a coulé.
      const lain = this.items.drop(t.matter, ...(near || bed > level - 0.05 ? [p.x, p.z] as const : this.ashore(p.x, p.z, level + (body.floats ? 0.03 : -0.55))), false, false, undefined, p.y);
      if (near) {
        lain.afloat = true;
        lain.home.y = 0;
      }
      this.effects.reglow(t.object, lain.object);
      lain.object.rotation.y = t.object.rotation.y;
    }
  }

  private spend(m: Matter): boolean {
    return this.bag.take([m]);
  }

  /** Faux si l'arbre n'a plus rien à donner. */
  private chop(tree: number, bite: number): boolean {
    const t = this.world.forest.trunks[tree], gift = TREE_GIFT[t.species];
    const w = this.work.get(tree) ?? { done: 0, left: gift.wood };
    this.work.set(tree, w);
    if (w.left === 0) {
      this.toast('Cet arbre n’a plus rien à céder.');
      return false;
    }
    this.sound.play('entailler');
    this.world.forest.shake(tree);
    const cut = new THREE.Vector3(t.x, this.eye.y - 0.35, t.z), toward = this.eye.clone().sub(cut).setY(0).normalize();
    this.effects.particles.burst('copeau', cut.addScaledVector(toward, 0.28), 14, toward);
    this.effects.particles.burst('poussiere', cut, 5, toward);
    w.done += bite * 0.6 * (1 + 0.6 * this.gift('durete')) * (1 + 0.5 * this.skill('bois'));
    // Un tranchant de métal détache deux branches d'un coup.
    const many = Math.min(w.left, w.done < 1 ? 0 : w.done < 2 ? 1 : 2);
    if (many) w.done = 0;
    for (let i = 0; i < many; i++) this.fall(t, w, cut, i);
    return true;
  }

  private hewn = 0;
  /** Un arbre couché se débite bien plus vite qu'un arbre debout. */
  private hew({ x, z, left }: { x: number; z: number; left: number }, bite: number): boolean {
    const at = new THREE.Vector3(x, heightAt(x, z) + 0.6, z), away = this.eye.clone().sub(at).setY(0).normalize();
    this.sound.play('entailler');
    this.effects.particles.burst('copeau', at, 14, away);
    this.hewn += bite * 0.9 * (1 + 0.5 * this.skill('bois'));
    if (this.hewn < 1) return true;
    this.hewn = 0;
    this.world.arrivals.split();
    this.toss(BASES.bois, at.clone().addScaledVector(away, 0.35), away.clone().multiplyScalar(0.8).setY(1.3));
    if (left % 2) this.toss(left === LOGS - 1 ? BASES.resine : BASES.bois, at.clone().addScaledVector(away, 0.35), away.clone().multiplyScalar(0.5).setY(1.8));
    if (left === 1) this.toast('Il n’en reste que des copeaux. La jungle fera le reste.');
    return true;
  }

  private fall(t: Trunk, w: { left: number }, cut: THREE.Vector3, i: number): void {
    const gift = TREE_GIFT[t.species];
    w.left--;
    const [x, z] = this.ahead(1.1 + i * 0.5, (w.left % 2 ? 1 : -1) * 0.9);
    // La branche tombe du houppier, et le vent en emporte les feuilles.
    const out = new THREE.Vector3(x - t.x, 0, z - t.z).normalize(), from = new THREE.Vector3(t.x, t.y + 3.4, t.z).addScaledVector(out, t.radius + 0.3);
    this.toss(BASES[gift.stem ?? 'bois'], from, out.clone().multiplyScalar(0.9));
    this.effects.particles.burst('feuille', from.clone().setY(from.y + 0.4), 7);
    if (w.left % 2) this.toss(BASES[gift.extra], cut.clone(), out.clone().multiplyScalar(0.7).setY(1.2));
  }

  private eat(m: Matter, nourishment: number): void {
    if (!this.spend(m)) return;
    this.vitals.eat(nourishment);
    if (m.plan && m.cooked) this.vitals.warm(0.35);
    // Un bouillon, du lait, un fruit : la soif y trouve son compte.
    this.vitals.drink(m.plan === 'potage' ? 0.25 : m.plan === 'lait' ? 0.35 : !m.plan && !m.cooked && m.props.vivant >= 0.5 && m.props.durete < 0.2 ? 0.08 : 0);
    if (m.keeps) this.receive(m.keeps);
    this.sound.play('manger');
    // Le vivant instable continue de vivre, une fois avalé.
    if (m.props.instabilite * m.props.vivant < 0.4) return;
    this.player.levitate(7);
    this.toast('Ça remue encore. Tes pieds pèsent soudain moins lourd.');
  }

  private light(m: Matter | null, lit: boolean): void {
    if (!m) return this.toast('Rien à enflammer dans le sac.');
    let [x, z] = this.ahead(1.6);
    const hearth = this.camp.hearthNear(x, z, 1.4);
    const four = hearth?.matter.plan === 'four' ? hearth : null, roofed = !!hearth && hearth.matter.plan !== 'foyer';
    if (four) [x, z] = this.camp.mouth(four);
    else if (hearth) ({ x, z } = hearth);
    if (this.camp.deckAt(x, z) !== null || this.camp.floorAt(x, z, this.player.feet) !== null) return this.toast('Pas sur les planches.');
    if (heightAt(x, z) < 0.35) return this.toast('Trop humide. La braise se noie.');
    if (!roofed && this.climate.rain > 0.3 && !this.camp.roofOver(x, z, ROOF_FIRE)) return this.toast('La pluie noie la braise. Il faudrait un toit.');
    // Une étincelle naît de deux choses dures ; le sac en contient-il ?
    const hard = this.bag.list().flatMap((s) => (s.count > 1 ? [s.matter, s.matter] : [s.matter])).map((k) => k.props.durete).sort((a, b) => b - a);
    if (!lit && (hard[0] ?? 0) * (hard[1] ?? 0) < 0.5) return this.toast('Rien à faire jaillir : il manque une étincelle.');
    if (!this.spend(m)) return;
    this.sound.play('allumer');
    const p = this.items.drop(m, x, z);
    this.items.collect(p);
    this.effects.particles.burst('etincelle', p.home.clone().setY(p.home.y + 0.25), 16);
    this.effects.ignite(p.object, burnTime(m) * (1 + 0.5 * this.skill('feu')) * (1 + this.gift('inflammabilite')) * this.shielded(x, z), four ? 0.34 : roofed ? 0.42 : 0.55 + 0.3 * m.props.inflammabilite);
    // Dans le four, seules les bûches du feu se voient.
    if (four) p.object.visible = false;
    this.discover('feu');
  }

  /** Le foyer du village, rallumé le soir par ceux qui y vivent. */
  private rekindle({ x, z }: { x: number; z: number }): void {
    const at = new THREE.Vector3(x, heightAt(x, z) + 0.05, z);
    if (this.effects.fireNear(at, 1.5) || (this.climate.rain > 0.3 && !this.camp.roofOver(x, z, ROOF_FIRE))) return;
    const logs = new THREE.Group();
    logs.position.copy(at);
    this.effects.ignite(logs, 420, 0.7);
  }

  /** Une coque neuve : à l'eau, ou à la place de ce qui flottait, dont on garde voile et gouvernail. */
  private refloat(m: Matter): void {
    if (ebb.value > 0.2 && !this.raft.exists) return this.toast('La mer est trop loin. Attends qu’elle revienne.');
    if (!this.raft.exists && !this.raft.launch(...this.ahead(2.6))) return this.toast('La mer brise trop fort ici.');
    if (!this.spend(m)) return;
    this.sound.play('eau');
    const back = this.raft.refloat(m), { ready, sails, helm } = this.raft.state, kind = m.plan as Hull, most = CRAFTS[kind].sails;
    for (const p of back) this.receive(p);
    if (back.length) this.announce([...new Set(back)].map((p) => `+ ${back.filter((q) => q === p).length} ${p.name}`).join('   '));
    this.effects.particles.burst('embrun', this.raft.group.position.clone().setY(0.3), 26);
    const rigged = `${sails ? 'La toile claque déjà.' : most > 1 ? `Il lui faut une voile, ${most === 2 ? 'deux' : 'trois'} si tu peux.` : 'Il lui faut une voile.'}${helm ? '' : ' Et un gouvernail.'}`;
    this.toast(kind === 'pirogue' ? (ready ? 'La coque file dès qu’on la touche. Le flotteur court à côté.' : 'Elle flotte comme une feuille, et roule au premier souffle. Il lui faudrait un bras posé sur l’eau.')
      : `${{ double: 'Deux étraves se posent ensemble, et rien ne penche.', voilier: 'Il s’assied dans l’eau sans un bruit.', goelette: 'La mer s’écarte, puis se referme autour d’elle. Tu parais petit, là-haut.' }[kind]} ${rigged}`);
    if (ready && kind === 'pirogue') this.discover('bras');
    this.saveState();
  }

  private extendRaft(m: Matter): void {
    if (!this.raft.exists && ebb.value > 0.2) return this.toast('La mer est trop loin. Attends qu’elle revienne.');
    if (!this.raft.exists && !this.raft.launch(...this.ahead(1.5))) return this.toast('La mer brise trop fort ici.');
    if (!this.spend(m)) return;
    this.sound.play('eau');
    const { ready: wasReady, load } = this.raft.state, old = this.raft.fit(m, raftSpot(this.raft.parts, m) ?? -1);
    if (old) this.receive(old);
    const { floats, ready, load: now, kind } = this.raft.state;
    if (isTrim(m)) {
      this.toast(m.plan === 'fanal' ? 'Pendue au mât, elle s’allumera avec la nuit.' : 'À la proue, elle regarde la mer avant toi.');
      return this.saveState();
    }
    if (kind !== 'radeau') {
      if (ready && !wasReady) {
        this.toast('Le flotteur mord l’eau, et la coque cesse de rouler.');
        this.discover('bras');
      } else if (!ready) this.toast(floats ? 'Le bras joue dans son logement : il faut le lier.' : 'Elle roule encore. Un flotteur au bout d’un bras la tiendrait.');
      return this.saveState();
    }
    if (ready && wasReady && isFloat(m)) this.toast(`Il s’enfonce moins : il porte ${now} kilos, au lieu de ${load}.${old ? ' Tu récupères l’ancien flotteur.' : ''}`);
    if (ready && !wasReady) {
      if (this.known.has('radeau')) this.toast('Il flotte, et il tient.');
      this.discover('radeau');
    } else if (!ready) {
      this.toast(floats < FLOATS_NEEDED ? 'Les vagues passent encore par-dessus.' : 'Il flotte, mais les flotteurs jouent entre eux : il faut les lier.');
    }
    this.saveState();
  }

  private saveState(): void {
    this.saveIn = SAVE_EVERY;
    write(STATE_KEY, JSON.stringify(this.snapshot()));
  }

  /** La partie telle qu'elle est : ce que l'on porte d'un côté, ce qui reste sur cette île de l'autre. */
  private snapshot(): Save {
    const { warmth, food, water } = this.vitals, { parts } = this.raft;
    return {
      isle: isle.id, ...(!this.started && this.from && { from: this.from }),
      warmth, food, water, belt: this.belt.save(), held: this.held?.key ?? null, ...(this.strain.size && { strain: Object.fromEntries([...this.strain].map(([k, n]) => [k, +n.toFixed(3)])) }), oil: Math.round(this.oil), days: this.climate.days, seed: this.seed, ...(this.knacks.length && { knacks: this.knacks }), looted: [...this.looted], ...(this.beasts.pages.size && { beasts: this.beasts.toJSON() }), known: [...this.known], ...(this.diary.leaves.length && { diary: this.diary.leaves }), ...(this.pondered.size && { thoughts: Object.fromEntries(this.pondered) }),
      raft: { ...this.raft.berth(this.gone || this.player.aboard || this.player.perched), parts },
      lands: {
        ...this.lands,
        [isle.id]: {
          ...(isle.far && this.started && { met: true as const, since: this.landed }), ...(this.lands[isle.id]?.help && { help: this.lands[isle.id]!.help }), lodes: this.world.veins.save(), ...(this.world.arrivals.found.size && { found: [...this.world.arrivals.found] }), ...(this.world.awakening && { waking: this.world.awakening.circle.toJSON() }), ...(this.world.folk && { folk: this.world.folk.meeting.toJSON() }), ...((this.world.settlers?.rules.people || this.world.settlers?.rules.laid) && { village: this.world.settlers.rules.toJSON() }), chart: this.chart.save(), ...(this.wild.save(this.climate.days) && { wild: this.wild.save(this.climate.days) }), ...(this.drove && { drove: { x: +this.drove.x.toFixed(2), z: +this.drove.z.toFixed(2), herd: this.drove.herd } }), camp: this.camp.built, wake: this.wake.toArray(), at: [+this.foot.x.toFixed(2), +this.foot.y.toFixed(2)],
          // Ce qui vole ou flotte encore est gardé là où il finira.
          left: [...this.items.pickups.filter((p) => !p.natural && !p.tag).map(({ matter, home }) => [matter, home.x, home.z, this.camp.floorAt(home.x, home.z, home.y, 0.05, true) === null ? undefined : home.y] as const), ...this.thrown.map((t) => [t.matter, ...this.ashore(t.object.position.x, t.object.position.z)] as const)]
            .slice(-MAX_LEFT).map(([m, x, z, y]) => [m, +x.toFixed(2), +z.toFixed(2), ...(y === undefined ? [] : [+y.toFixed(2)])] as [Matter, number, number, number?]),
        },
      },
    };
  }

  private restoreState(): void {
    const s = load(), land = s?.lands[isle.id];
    if (!s) return;
    this.vitals.warmth = s.warmth;
    this.vitals.food = s.food;
    this.vitals.water = s.water ?? 0.8;
    this.belt.restore(s.belt, (k) => this.isToolKey(k));
    this.recall = s.held ?? null;
    this.strain = new Map(Object.entries(s.strain ?? {}));
    this.climate.days = s.days;
    this.seed = isle.far ? isle.seed : (s.seed ?? this.seed);
    this.knacks = [...(s.knacks ?? [])];
    this.morning = Math.floor(s.days);
    this.diary.restore(s.diary);
    if (s.from) this.diary.note(s.days, 'mer', `${atSea(CRAFTS[craftOf(s.raft.parts)].days)}, puis ${isle.id === 'grande' ? 'un lagon' : isle.far ? `une plage sans nom. Tu l’appelleras ${isle.name}` : 'la plage à l’épave'}.`);
    this.from = s.from;
    this.oil = s.oil ?? LAMP_SECONDS;
    this.beasts.restore(s.beasts);
    for (const id of land?.found ?? []) this.world.arrivals.found.add(id);
    this.lands = s.lands;
    for (const id of s.looted) if (SPOTS.some((p) => p.id === id) || /^ile-\d+:/.test(id)) this.looted.add(id);
    const ids = new Set(BRANCHES.flatMap((b) => b.items.map((d) => d.id)));
    for (const id of s.known) if (ids.has(id)) this.known.add(id);
    for (const [id, n] of Object.entries(s.thoughts ?? {})) if (ids.has(id as DiscoveryId)) this.pondered.set(id as DiscoveryId, n);
    // Un ouvrage illisible ne doit pas emporter les autres.
    const each = <T>(list: readonly T[], run: (o: T) => void) => list.forEach((o) => {
      try {
        run(o);
      } catch (e) {
        console.warn('Sauvegarde : élément illisible', e);
      }
    });
    each(land?.camp ?? [], (b) => this.camp.place(b as Structure));
    if (land?.drove) this.drove = { ...land.drove, loose: true };
    if (land?.wake) this.wake.fromArray(land.wake);
    each(land?.left ?? [], ([m, x, z, y]) => this.items.drop(m, x, z, false, false, undefined, y));
    const { x, z, yaw, parts } = s.raft, here = x !== undefined && z !== undefined && isle.id === s.isle, beach = [4, -6, 9, -11, 14].map((bx): [number, number] => [bx, shoreZ(bx) + 1]);
    if (!parts.length) return;
    this.raft.rebuild(parts);
    // Là où on l'a laissé ; sinon le long d'un ponton ou du port ; sinon seulement, sur la plage.
    if (here && yaw !== undefined && this.raft.settle(x, z, yaw)) return;
    if (moorages(planksOf(land), craftOf(parts)).some((m) => this.raft.settle(m.x, m.z, m.yaw))) return;
    if (![...(here ? [[x, z] as [number, number]] : []), ...beach].some((p) => this.raft.launch(...p))) this.raft.put(4, shoreZ(4) + 6);
  }

  private syncBag(): void {
    write(SAVE_KEY, this.bag.serialize());
    const room = this.owns('panier') ? BELT_WIDE : BELT_SIZE;
    if (room !== this.belt.slots.length) this.belt.resize(room);
    this.belt.prune((k) => this.bag.count(k) > 0);
    this.provision();
    if (this.held && !this.bag.count(this.held.key)) {
      // Le dernier vient de partir (lancé, mangé, posé) : la main est déjà vide.
      this.hand.release();
      this.hold(null);
    } else this.beltBar.show(this.held);
  }

  /** Les deux places de vivres, d'après le sac. */
  private provision(): void {
    this.belt.feed(this.bag.list().filter((s) => familyOf(s.matter) === 'vivre').map(({ matter: m }) => ({ key: m.key, ready: !!(m.cooked || m.smoked || m.plan), feeds: portionsOf(m) })));
  }

  /** Point au sol devant le joueur. */
  private ahead(distance: number, turn = 0): [number, number] {
    const a = Math.atan2(this.forward.x, this.forward.z) + turn;
    return [this.eye.x + Math.sin(a) * distance, this.eye.z + Math.cos(a) * distance];
  }

  private drop(matter: Matter, n: number): void {
    const from = this.eye.clone().addScaledVector(this.forward, 0.5);
    from.y -= 0.35;
    for (let i = 0; i < n; i++) {
      if (!this.bag.take([matter])) return;
      const [x, z] = this.ahead(1.5 + (i % 3) * 0.28, ((i + 1) >> 1) * (i % 2 ? 0.24 : -0.24));
      const o = this.toss(matter, from.clone(), new THREE.Vector3(x - from.x, 0.35, z - from.z).multiplyScalar(1.5));
      const light = matter.props.vivant * matter.props.instabilite;
      if (light > 0.25 && !i) this.effects.glow(o, 0x4fe0c4, 9 * light);
    }
  }

  /** `n` fois de suite, tant que les pièces suffisent ; un effet imprévu arrête la série. */
  private assemble(parts: Matter[], n = 1): Assembly | null {
    if (!canAssemble(parts) || !this.bag.take(parts)) return null;
    const result = assemble(parts);
    this.sound.play(result.effect ? CUES[result.effect.kind] : 'assembler');
    if (!result.effect) {
      let made = 1;
      while (made < n && this.bag.take(parts)) made++;
      this.receive(result.item, made);
    } else this.unleash(result.item, result.effect, parts);
    if (result.plan?.id === 'fanal') this.oil = LAMP_SECONDS;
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
        this.receive(item);
        around(parts.reduce((a, b) => (b.props.vivant > a.props.vivant ? b : a)), 2 + Math.round(power * 2), true);
        break;
      case 'resonance':
        this.receive(item);
        this.effects.reveal(this.items, 12 + power * 20);
        break;
      case 'levitation': {
        this.receive(item);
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

/** Ce qu'une fournée apprend, d'après ce qui en sort. */
function forgings(m: Matter): DiscoveryId[] {
  const metals = Object.keys(m.content);
  if (m.plan === 'fonte') return ['fonte', ...(metals.length > 1 && m.forged!.grade > 1.3 ? ['alliage' as const] : [])];
  if (m.fired) return ['pot'];
  return m.key === 'ferbrut' ? ['forge'] : m.key === 'astre' ? ['tombe'] : m === BASES[m.key as BaseId] ? ['metal'] : [];
}
const UP = new THREE.Vector3(0, 1, 0);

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
