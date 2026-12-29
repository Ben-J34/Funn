import { assemble } from '../craft/assemble';
import { BASES, type Matter } from '../craft/matter';
import { SIDES, shelterState } from '../craft/shelter';
import { PLOT, sprouts } from '../survival/garden';
import { founded } from '../survival/herd';
import type { Colony, Step } from '../survival/neighbours';
import { pieceOf } from '../survival/village';
import type { Camp, Structure } from './camp';
import { PEN } from './homestead';
import { plan } from './large';
import { stock } from './relics';
import { heightAt, shoreZ, slopeAt } from './terrain';

/**
 * Le campement de ceux qui s'installent sur une île lointaine. Ce sont de vrais ouvrages, marqués `theirs` : on s'y abrite, on y boit, on s'y
 * cogne ; on ne les démonte pas et l'on n'y prend rien.
 */
interface Spot { x: number; z: number; yaw: number }
/** Sol où l'on ne peut rien poser. */
type Shut = (x: number, z: number, pad: number) => boolean;
type Built = Exclude<Step, 'gens'>;

/** Place que chacun demande, du centre au bord. */
const WIDE: Record<Built, number> = { grenier: 1.5, feu: 0.9, tente: 1.9, champ: 1.2, puits: 1.1, cabane: 2.1, atelier: 1.2, enclos: PEN.r + 0.4, lampe: 0.4, four: 1.2, fumoir: 1 };

let made: Record<Exclude<Built, 'champ' | 'cabane' | 'tente'>, Matter> | null = null;
function works() {
  if (made) return made;
  const { bois, pierre, liane, argile, toile, resine } = BASES, make = (...m: Matter[]) => assemble(m).item, { claie, toit, foyer } = stock();
  return (made = {
    feu: foyer, grenier: make(claie, claie, toit, bois), puits: make(pierre, pierre, bois, liane), atelier: make(claie, pierre, bois, bois), enclos: make(claie, claie, claie, liane),
    lampe: make(make(claie, toile, resine), bois), four: make(pierre, pierre, argile, argile), fumoir: make(toit, claie),
  });
}

/** Un disque assez plat et libre, à quelques endroits près. */
const flat = (x: number, z: number, r: number, bump: number, shut: Shut): boolean => {
  const h = heightAt(x, z);
  if (h < 1.3 || slopeAt(x, z) > 0.32 || shut(x, z, 0.3)) return false;
  for (let k = 0; k < 10; k++) {
    const a = k * 0.6283, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
    if (Math.abs(heightAt(px, pz) - h) > bump || shut(px, pz, 0.15)) return false;
  }
  return true;
};

/** Le cœur du campement : là où l'on va à pied depuis la plage, à l'écart du vestige, avec de quoi bâtir autour. */
export function hearthland(shut: Shut): Spot | null {
  const { walk, relic } = plan(), land = shoreZ(0) - 9;
  let best: Spot | null = null, top = 0;
  const lots = walk.filter(([x, z, y]) => y > 1.5 && Math.hypot(x, z - land) > 24 && Math.hypot(x - relic.x, z - relic.z) > 15), every = Math.max(1, Math.floor(lots.length / 160));
  for (let i = 0; i < lots.length; i += every) {
    const [x, z] = lots[i];
    if (!flat(x, z, 1.5, 0.45, shut)) continue;
    let room = 0;
    for (let k = 0; k < 26; k++) {
      const a = k * 2.39996, r = 3.5 + k * 0.4;
      if (flat(x + Math.sin(a) * r, z + Math.cos(a) * r, 1.3, 0.5, shut)) room++;
    }
    // À place égale, plutôt près de la mer.
    const score = room - Math.hypot(x, z - land) * 0.03;
    if (score > top) [top, best] = [score, { x, z, yaw: Math.atan2(-x, land - z) }];
  }
  return best;
}

/** Où poser la suite, en tournant autour du grenier ; l'entrée le regarde. */
function around(c: Spot, what: Built, camp: Camp, shut: Shut): Spot | null {
  const near = what === 'feu' ? 3.2 : 4.6, wide = WIDE[what];
  for (let i = 0; i < 260; i++) {
    const a = i * 2.39996 + 0.9, r = near + i * 0.075, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
    if (camp.built.some((s) => Math.hypot(s.x - x, s.z - z) < wide + (WIDE[of(s)] ?? 2) + 0.7) || camp.landmarks.some((o) => Math.hypot(o.x - x, o.z - z) < o.reach + wide + 0.7)) continue;
    if (flat(x, z, wide, what === 'cabane' || what === 'enclos' ? 0.5 : 0.4, shut)) return { x, z, yaw: Math.atan2(c.x - x, c.z - z) };
  }
  return null;
}
/** L'ouvrage, dit dans les mots d'ici. */
const NAMES: Partial<Record<NonNullable<Matter['plan']>, Built>> = { grenier: 'grenier', foyer: 'feu', parcelle: 'champ', puits: 'puits', atelier: 'atelier', enclos: 'enclos', reverbere: 'lampe', four: 'four', fumoir: 'fumoir', ossature: 'cabane' };
const of = (s: Structure): Built => NAMES[s.matter.plan!] ?? 'tente';

/** Pose une chose de plus ; `seen` retient ce qui se ferait sous les yeux du joueur. Rend l'ouvrage, ou null, et dans ce cas s'il faut attendre. */
export function lay(what: Built, colony: Colony, camp: Camp, shut: Shut, days: number, seen: (x: number, z: number) => boolean = () => false): Structure | 'attendre' | null {
  const heart = camp.built.find((s) => s.theirs && s.matter.plan === 'grenier'), at = heart ? around(heart, what, camp, shut) : hearthland(shut);
  if (!at) return null;
  if (seen(at.x, at.z)) return 'attendre';
  const all = stock(), n = camp.built.length, put = (s: Omit<Structure, keyof Spot>) => {
    camp.place({ ...s, ...at, theirs: true });
    return camp.built[camp.built.length - 1];
  };
  if (what === 'tente') return put({ matter: all.tente, parts: [{ matter: all.epais }, { matter: all.litiere }] });
  if (what === 'champ') {
    const seeds = [...colony.goods.filter(sprouts), BASES.igname, BASES.baies];
    return put({ matter: PLOT, crop: { matter: seeds[n % seeds.length], since: days - 0.4, water: [days] } });
  }
  if (what === 'enclos') {
    const herd = founded(n % 2 ? 'chevre' : 'rale', days);
    return put({ matter: works().enclos, herd: { ...herd, n: 2, fed: days + 2 } });
  }
  if (what === 'cabane') {
    const s = put({ matter: pieceOf('ossature') });
    camp.fit(s, pieceOf('toit'));
    for (let k = 0; k < 6 && shelterState(s.matter, s.parts ?? []).walls < SIDES.cabane; k++) camp.fit(s, pieceOf('mur'));
    camp.fit(s, pieceOf('litiere'));
    camp.fit(s, pieceOf('porte'));
    return s;
  }
  const s = put({ matter: works()[what] });
  if (what === 'grenier') {
    s.stash!.add(BASES.igname, 6);
    s.stash!.add(BASES.poisson, 6);
    s.stash!.add(BASES.baies, 5);
  }
  return s;
}
