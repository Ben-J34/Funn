import { SAVE_KEY, STATE_KEY, leaveWith, pack, read, unpack } from '../survival/save';

/** Sous le bouton de départ : garder une copie de la partie, en reprendre une, ou tout recommencer. */
export function offerCopies(): void {
  const row = document.getElementById('keep')!, state = read(STATE_KEY);
  const link = (text: string, run: (b: HTMLButtonElement) => void) => {
    const b = Object.assign(document.createElement('button'), { textContent: text });
    b.onclick = () => run(b);
    row.append(b);
  };
  /** Ce qui efface la partie en cours demande un second appui. */
  const sure = (question: string, run: () => void) => (b: HTMLButtonElement) => {
    if (!state || b.dataset.sure) return run();
    const before = b.textContent;
    b.dataset.sure = '1';
    b.textContent = question;
    setTimeout(() => {
      delete b.dataset.sure;
      b.textContent = before;
    }, 4000);
  };
  if (state) link('Garder une copie', () => {
    const url = URL.createObjectURL(new Blob([pack(state, read(SAVE_KEY) ?? '[]')], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `naufrage-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  link('Reprendre une copie', sure('Elle remplacera ta partie. Continuer ?', () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.onchange = async () => {
      const copy = unpack((await input.files?.[0]?.text()) ?? '');
      if (copy) leaveWith(copy.state, copy.bag);
      else document.getElementById('intro-text')!.textContent = 'Ce fichier n’est pas une copie de ta partie. Rien n’a changé.';
    };
    input.click();
  }));
  if (state) link('Nouvelle partie', sure('Tout effacer ?', () => leaveWith(null, null)));
}
