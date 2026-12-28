import type { Bag } from '../craft/bag';
import { BELT_SIZE, type Belt } from '../craft/belt';
import type { Matter } from '../craft/matter';
import { plainKey, wearOf } from '../craft/wear';
import type { Thumbs } from './thumbs';

/** Ceinture affichée au bas de l'écran : une touche ou un doigt suffit pour changer d'objet. */
export class BeltBar {
  private readonly root = document.getElementById('belt')!;
  /** Range ce qu'on tient : visible seulement quand la main est prise. */
  private readonly release = document.getElementById('release') as HTMLButtonElement;
  private readonly tiles: HTMLButtonElement[] = [];

  constructor(private readonly bag: Bag, private readonly belt: Belt, private readonly thumbs: Thumbs, private readonly onPick: (slot: number) => void, onRelease: () => void) {
    this.release.onclick = onRelease;
    this.fit();
  }

  /** Autant de cases que de places : un panier en ajoute. */
  private fit(): void {
    const n = this.belt.slots.length, open = document.getElementById('open-bench')!;
    while (this.tiles.length > n) this.tiles.pop()!.remove();
    for (let i = this.tiles.length; i < n; i++) {
      const b = document.createElement('button');
      b.className = 'slot';
      b.innerHTML = `<i class="thumb"></i><kbd>${i + 1}</kbd><b></b>`;
      b.onclick = () => this.onPick(i);
      this.root.insertBefore(b, open);
      this.tiles.push(b);
    }
    this.root.classList.toggle('wide', n > BELT_SIZE);
  }

  show(held: Matter | null): void {
    if (this.tiles.length !== this.belt.slots.length) this.fit();
    this.release.hidden = !held;
    if (held) this.release.lastElementChild!.textContent = `Ranger : ${held.name}`;
    const byKey = new Map(this.bag.list().map((s) => [s.matter.key, s]));
    this.tiles.forEach((b, i) => {
      const key = this.belt.slots[i], s = key ? byKey.get(key) : undefined, pic = b.firstElementChild as HTMLElement;
      b.classList.toggle('empty', !s);
      b.setAttribute('aria-pressed', String(!!s && s.matter.key === held?.key));
      b.setAttribute('aria-label', s ? `Tenir : ${s.matter.name}` : 'Place libre');
      b.title = s?.matter.name ?? '';
      b.dataset.dull = String(s ? wearOf(s.matter).dull : 0);
      b.lastElementChild!.textContent = s && s.count > 1 ? String(s.count) : '';
      if (pic.dataset.thumb === (s ? plainKey(s.matter) : '')) return;
      pic.style.backgroundImage = '';
      if (s) this.thumbs.paint(pic, s.matter);
      else pic.dataset.thumb = '';
    });
  }
}
