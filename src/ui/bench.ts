import { MAX_PARTS, USES, canAssemble, omen, type Assembly, type EffectKind, type Use } from '../craft/assemble';
import type { Bag } from '../craft/bag';
import { PROPERTIES, PROPERTY_LABELS, type Matter, type Property } from '../craft/matter';

const SHORT: Record<Property, string> = { durete: 'dur', inflammabilite: 'feu', souplesse: 'souple', vivant: 'vivant', instabilite: 'instable' };
const USE_LABELS: Record<Use, string> = {
  frapper: 'Frapper', trancher: 'Trancher', lier: 'Lier', bruler: 'Brûler', eclairer: 'Éclairer', nourrir: 'Nourrir',
};
const OMENS = {
  calme: 'Rien ne bouge.',
  trouble: 'Un léger frémissement parcourt les pièces.',
  menace: 'Les pièces tremblent. Quelque chose va se passer.',
};
const EFFECT_TEXT: Record<EffectKind, string> = {
  embrasement: 'Une étincelle, et tout s’embrase ! Tu le lâches juste à temps.',
  detonation: 'Une détonation sourde. Il n’en reste que des morceaux.',
  croissance: 'L’assemblage bourgeonne : de jeunes pousses jaillissent autour de toi.',
  resonance: 'Il vibre, et l’île répond : tu perçois chaque matière à travers le décor.',
  levitation: 'Ton poids s’efface. Autour de toi, les choses quittent le sol.',
};

export interface BenchActions {
  assemble(parts: Matter[]): Assembly | null;
  drop(matter: Matter): void;
  close(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

function meter(label: string, value: number): HTMLElement {
  const row = el('div', label, 'meter');
  const bar = el('span');
  bar.style.setProperty('--v', value.toFixed(2));
  row.append(bar);
  return row;
}

/** Panneau d'atelier : choisir 2 à 4 pièces, sentir le risque, assembler, lire le résultat. */
export class Bench {
  private readonly root = document.getElementById('bench')!;
  private parts: Matter[] = [];
  private last: Assembly | null = null;

  constructor(private readonly bag: Bag, private readonly actions: BenchActions) {}

  get open(): boolean {
    return !this.root.hidden;
  }

  toggle(open: boolean): void {
    this.root.hidden = !open;
    if (open) {
      this.last = null;
      this.render();
    } else {
      this.parts = [];
    }
  }

  render(): void {
    const scroll = this.root.scrollTop;
    const head = el('header');
    const close = el('button', 'Fermer');
    close.onclick = () => this.actions.close();
    head.append(el('h2', 'Atelier'), close);

    const slots = el('div');
    slots.id = 'slots';
    for (let i = 0; i < MAX_PARTS; i++) {
      const part = this.parts[i];
      const b = el('button', part?.name ?? (i === 0 ? 'Cœur' : '+'), part ? '' : 'empty');
      b.disabled = !part;
      if (part) b.title = 'Retirer';
      b.onclick = () => {
        this.parts.splice(i, 1);
        this.render();
      };
      slots.append(b);
    }
    const mood = omen(this.parts);
    const omenLine = el('p', this.parts.length < 2 ? 'Choisis au moins deux pièces. La première, le cœur, compte davantage.' : OMENS[mood], mood);
    omenLine.id = 'omen';
    const make = el('button', 'Assembler');
    make.id = 'make';
    make.disabled = !canAssemble(this.parts);
    make.onclick = () => {
      const result = this.actions.assemble(this.parts);
      if (!result) return;
      this.last = result;
      this.parts = [];
      this.render();
      this.root.scrollTop = 0;
    };

    this.root.replaceChildren(head, slots, omenLine, make);
    if (this.last) this.root.append(this.outcome(this.last));
    this.root.append(el('h3', 'Dans ton sac'), this.stock());
    this.root.scrollTop = scroll;
  }

  private stock(): HTMLElement {
    const list = el('div', '', 'stock');
    const stacks = this.bag.list();
    if (!stacks.length) list.append(el('p', 'Vide. La plage et le pied des arbres ont de quoi le remplir.'));
    for (const { matter, count } of stacks) {
      const left = count - this.parts.filter((p) => p.key === matter.key).length;
      const row = el('div', '', 'row');
      const add = el('button', '', 'add');
      add.append(el('span', matter.name), el('b', `×${left}`), el('i', PROPERTIES.map((k) => `${SHORT[k]} ${Math.round(matter.props[k] * 100)}`).join(' · ')));
      add.disabled = left < 1 || this.parts.length >= MAX_PARTS;
      add.onclick = () => {
        this.parts.push(matter);
        this.render();
      };
      const drop = el('button', 'Poser');
      drop.disabled = left < 1;
      drop.onclick = () => {
        this.actions.drop(matter);
        this.render();
      };
      row.append(add, drop);
      list.append(row);
    }
    return list;
  }

  private outcome(r: Assembly): HTMLElement {
    const box = el('div', '', 'outcome');
    box.append(el('strong', r.item.name));
    if (r.effect) box.append(el('p', EFFECT_TEXT[r.effect.kind], 'effect'));
    const best = USES.filter((u) => r.uses[u] >= 0.25).sort((a, b) => r.uses[b] - r.uses[a]).slice(0, 3);
    box.append(el('h3', best.length ? 'Bon pour' : 'Bon à rien, sinon comme matière'));
    for (const u of best) box.append(meter(USE_LABELS[u], r.uses[u]));
    box.append(el('h3', 'Nature'), meter('Tenue', r.cohesion));
    for (const k of PROPERTIES) box.append(meter(PROPERTY_LABELS[k], r.item.props[k]));
    return box;
  }
}
