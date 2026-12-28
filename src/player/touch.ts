import type { playerController } from 'three-player-controller';

const RADIUS = 56;

/** Commandes tactiles : joystick à gauche (là où le pouce se pose), regard à droite. Le saut reste au clavier. */
export function bindTouch(body: playerController): void {
  const zone = document.getElementById('stick-zone')!;
  const base = document.getElementById('stick')!;
  const knob = document.getElementById('knob')!;
  const look = document.getElementById('look-zone')!;

  let stickId = -1, ox = 0, oy = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== -1) return;
    stickId = e.pointerId;
    zone.setPointerCapture(stickId);
    const r = zone.getBoundingClientRect();
    ox = e.clientX;
    oy = e.clientY;
    base.style.left = `${ox - r.left}px`;
    base.style.top = `${oy - r.top}px`;
    base.classList.add('held');
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    const dx = e.clientX - ox, dy = e.clientY - oy;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, RADIUS / len);
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const push = len < 8 ? 0 : Math.min(1, len / RADIUS) / len;
    // Pousser au-delà du bord fait courir.
    body.setInput({ moveX: dx * push, moveY: -dy * push, shift: len > RADIUS * 1.25 });
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = -1;
    knob.style.transform = '';
    base.style.left = base.style.top = '';
    base.classList.remove('held');
    body.setInput({ moveX: 0, moveY: 0, shift: false });
  };
  for (const type of ['pointerup', 'pointercancel'] as const) zone.addEventListener(type, release);

  let lookId = -1, lx = 0, ly = 0;
  look.addEventListener('pointerdown', (e) => {
    if (lookId !== -1) return;
    lookId = e.pointerId;
    look.setPointerCapture(lookId);
    lx = e.clientX;
    ly = e.clientY;
  });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    body.setInput({ lookDeltaX: (e.clientX - lx) * 0.6, lookDeltaY: (e.clientY - ly) * 0.6 });
    lx = e.clientX;
    ly = e.clientY;
  });
  const drop = (e: PointerEvent) => {
    if (e.pointerId === lookId) lookId = -1;
  };
  for (const type of ['pointerup', 'pointercancel'] as const) look.addEventListener(type, drop);
}

/**
 * Boutons de jeu au doigt : ils répondent dès l'appui, quel que soit le doigt. Le navigateur, lui, n'envoie un `click` que pour le premier
 * posé : un pouce sur le joystick empêchait de ramasser. Et en marchant, l'objet n'est souvent plus à portée quand le doigt se lève.
 */
export function bindTaps(root: HTMLElement): void {
  let finger = -1, until = 0;
  root.addEventListener('pointerdown', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (e.pointerType === 'mouse' || !button || button.disabled) return;
    finger = e.pointerId;
    button.click();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) document.addEventListener(type, (e) => {
    if (e.pointerId !== finger) return;
    finger = -1;
    until = performance.now() + 400;
  }, true);
  // Le `click` du navigateur arrive ensuite : le geste a déjà eu lieu.
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || (finger === -1 && performance.now() > until)) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
