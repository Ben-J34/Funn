import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { playerController } from 'three-player-controller';
import { heightAt } from '../world/terrain';
import { seaAt } from '../world/tide';

/** La bibliothèque raisonne en centimètres ; le monde est en mètres. */
const SCALE = 0.01;
const WALK = 1.9;
const RUN = 4.2;
const GRAVITY = -11;
const JUMP = 4.1;
/** Profondeur à partir de laquelle la houle repousse le joueur. */
const MAX_DEPTH = 1.1;

export class Player {
  readonly body = new playerController();
  private readonly safe = new THREE.Vector3();
  private readonly neck = new THREE.Vector3();
  private lift = 0;
  /** Pont sous les pieds (radeau) : tant qu'il est là, la marche est suspendue. */
  private deck: THREE.Object3D | null = null;
  /** Part de la course que le corps permet, de 0 à 1. */
  vigour = 1;
  /** Allonge du pas. */
  stride = 1;
  /** À l'affût : part de la marche que l'on garde, et l'on ne court plus. */
  creep = 1;
  /** Debout sur l'épave : la mer est dessous, plus autour. */
  private perch: ((x: number, z: number) => number | null) | null = null;

  /** Hauteur d'un ponton sous un point, ou null : on y marche au-dessus de l'eau. */
  planks: (x: number, z: number, feet: number) => number | null = () => null;
  private readonly decks: ReturnType<playerController['addCollider']>[] = [];

  /** Tabliers des pontons : ajoutés et retirés en cours de partie, au contraire du reste. */
  setDecks(sources: THREE.Object3D[]): void {
    for (const d of this.decks.splice(0)) this.body.removeCollider(d);
    for (const source of sources) {
      source.updateMatrixWorld(true);
      this.decks.push(this.body.addCollider({ motion: 'static', shape: { kind: 'mesh', source }, useWorker: false }));
    }
  }

  /** Eau où l'on trempe ; nulle sur l'épave et sur un ponton. */
  get depth(): number {
    const p = this.position;
    return this.deck || this.perch || this.dry(p) ? 0 : Math.max(0, seaAt(p.x, p.z) - heightAt(p.x, p.z));
  }
  private dry({ x, y, z }: THREE.Vector3): boolean {
    const floor = this.planks(x, z, this.feet);
    return floor !== null && y > floor + this.body.getCapsuleGroundHeight() - 0.35;
  }

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly touch: boolean) {}

  async init(scene: THREE.Scene, canvas: HTMLElement, colliders: THREE.Object3D[], spawn: THREE.Vector3, yaw: number) {
    // Vue subjective : la bibliothèque exige un modèle, on lui donne un gabarit invisible.
    const model = new THREE.Group();
    const dummy = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.8, 0.4), new THREE.MeshBasicMaterial());
    dummy.position.y = 0.9;
    dummy.visible = false;
    model.add(dummy);

    await this.body.init({
      scene,
      camera: this.camera,
      controls: new OrbitControls(this.camera, canvas),
      initPos: spawn,
      isFirstPerson: true,
      bindLookEvents: !this.touch,
      isShowMobileControls: false, // sa détection rate l'iPad ; voir touch.ts
      mouseSensitivity: 4,
      keyMap: { toggleView: null, toggleFly: null, toggleVehicle: null },
      playerModelConfig: {
        model,
        animations: [],
        scale: SCALE,
        idleAnim: '', walkAnim: '', runAnim: '', jumpAnim: '',
        speed: WALK / SCALE,
        runSpeed: RUN / SCALE,
        gravity: GRAVITY / SCALE,
        jumpHeight: JUMP / SCALE,
        acceleration: 9,
        deceleration: 11,
        rotateY: yaw,
        firstPersonCameraOffset: [0, 16, 4],
      },
      colliders: [{ motion: 'static', shape: { kind: 'mesh', source: colliders } }],
    });
    // Sans cela la caméra reste une image ou deux à l'origine, sous le sol.
    this.body.setFirstPersonCamera();
    this.safe.copy(spawn);
    this.neck.copy(this.camera.position);
  }

  /** Mouvement de la tête autour de sa place : décalage vertical et latéral en mètres, roulis en radians. */
  nod(y: number, x: number, roll: number): void {
    this.camera.position.set(this.neck.x + x, this.neck.y + y, this.neck.z);
    // Le contrôleur n'utilise pas le roulis : on peut l'animer sans conflit.
    this.camera.rotation.z = roll;
  }

  /** Hauteur des pieds. */
  get feet(): number {
    return this.position.y - this.body.getCapsuleGroundHeight();
  }

  get position(): THREE.Vector3 {
    return this.body.getPosition();
  }

  /** Coupe les commandes pendant l'atelier, pour libérer la souris et le clavier. */
  setActive(active: boolean): void {
    this.body.setInput({ moveX: 0, moveY: 0, jump: false, shift: false });
    this.body.setBindKeyboardEvents(active);
    // Au tactile, ce mode réclamerait la capture de la souris et bloquerait joystick et boutons.
    this.body.setBindLookEvents(active && !this.touch);
    if (!active && document.pointerLockElement) document.exitPointerLock();
  }

  /** Commande de déplacement dans le repère du monde (x, z), longueur 0 à 1. */
  heading(out: THREE.Vector2): THREE.Vector2 {
    const i = (this.body as any).input;
    const x = i.analogMoveX || Number(i.rgt) - Number(i.lft), y = i.analogMoveY || Number(i.fwd) - Number(i.bkd);
    const f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    out.set(f.x * y - f.z * x, f.z * y + f.x * x);
    return out.length() > 1 ? out.normalize() : out;
  }

  /** Monte à bord. `userData.stand` : où l'on se tient sur le pont, dans le repère du bateau, et de combien il est surélevé. */
  board(deck: THREE.Object3D): void {
    this.perch = null;
    this.deck = deck;
  }

  /** Repose le joueur au sol, à l'endroit donné. */
  land(x: number, z: number, y = heightAt(x, z)): void {
    this.deck = this.perch = null;
    const at = new THREE.Vector3(x, y + this.body.getCapsuleGroundHeight() + 0.15, z);
    this.body.reset(at);
    this.safe.copy(at);
  }

  /** Monte sur un plancher hors de l'eau, décrit par sa hauteur en tout point (null hors du bord). */
  climb(at: THREE.Vector3, floor: (x: number, z: number) => number | null): void {
    this.deck = null;
    this.perch = floor;
    const p = new THREE.Vector3(at.x, at.y + this.body.getCapsuleGroundHeight() + 0.15, at.z);
    this.body.reset(p);
    this.safe.copy(p);
  }

  get perched(): boolean {
    return this.perch !== null;
  }

  get running(): boolean {
    const v = this.body.playerVelocity;
    return Math.hypot(v.x, v.z) > WALK * 1.35;
  }

  get aboard(): boolean {
    return this.deck !== null;
  }

  /** Allège le joueur pendant `seconds` secondes. */
  levitate(seconds: number): void {
    this.lift = Math.max(this.lift, seconds);
    this.body.setGravity((GRAVITY * 0.22) / SCALE);
  }

  /** Souffle : projette le joueur le long de `dir`, avec un petit envol. */
  push(dir: THREE.Vector3, force: number): void {
    this.body.playerVelocity.add(new THREE.Vector3(dir.x * force, Math.abs(force) * 0.6, dir.z * force));
  }

  update(dt: number): void {
    if (this.lift > 0 && (this.lift -= dt) <= 0) this.body.setGravity(GRAVITY / SCALE);

    if (this.deck) {
      const [x, z, y = 0] = (this.deck.userData.stand as [number, number, number?] | undefined) ?? [0, 0];
      this.body.playerVelocity.set(0, 0, 0);
      this.deck.updateMatrix();
      this.position.set(x, y, z).applyMatrix4(this.deck.matrix).y += 0.12 + this.body.getCapsuleGroundHeight();
      return;
    }
    const depth = this.depth;
    const drag = 1 - 0.6 * Math.min(1, depth / MAX_DEPTH);
    const pace = drag * this.stride * this.creep;
    this.body.setPlayerSpeed((WALK * pace) / SCALE);
    this.body.setPlayerRunSpeed(((WALK + (this.creep < 1 ? 0 : RUN - WALK) * this.vigour) * pace) / SCALE);
    void this.body.update(dt);

    const after = this.position;
    if (this.perch) {
      // Passé par-dessus bord, ou à travers une planche : on se rattrape là où l'on tenait.
      const floor = this.perch(after.x, after.z);
      if (floor === null || after.y < floor) this.body.reset(this.safe);
      else if (after.y < floor + this.body.getCapsuleGroundHeight() + 0.4) this.safe.copy(after).setY(after.y + 0.05);
      return;
    }
    if (this.depth > MAX_DEPTH) {
      this.carry();
      this.body.reset(this.safe);
    } else this.safe.copy(after);
  }

  /** La mer qui revient a couvert la place où l'on tenait : elle porte vers le bord. */
  private carry(): void {
    const s = this.safe, deep = () => seaAt(s.x, s.z) - heightAt(s.x, s.z) > MAX_DEPTH - 0.03;
    if (!deep()) return;
    for (let i = 0; i < 400 && deep(); i++) {
      const gx = heightAt(s.x + 0.6, s.z) - heightAt(s.x - 0.6, s.z), gz = heightAt(s.x, s.z + 0.6) - heightAt(s.x, s.z - 0.6), l = Math.hypot(gx, gz);
      // Sur une bosse du fond, plus de pente à suivre : droit vers l'île.
      const r = Math.hypot(s.x, s.z) || 1, [ux, uz] = i < 40 && l > 0.01 ? [gx / l, gz / l] : [-s.x / r, -s.z / r];
      s.x += ux * 0.1;
      s.z += uz * 0.1;
    }
    s.y = heightAt(s.x, s.z) + this.body.getCapsuleGroundHeight() + 0.05;
  }
}
