import { expect, it } from 'vitest';
import { BASES } from '../craft/matter';
import { DAWN, stormAt } from './climate';
import { EVENTS, HOLES, buried, ebbAt, eventAt, flowing, landing, showerAt, washedUp, type EventId, type Happening } from './events';
import { SEASON_DAYS } from './seasons';

/** Tout ce qui arrive en `days` jours. */
function log(days: number): Record<EventId, Happening[]> {
  const out = Object.fromEntries(EVENTS.map((id) => [id, []])) as unknown as Record<EventId, Happening[]>;
  for (let d = DAWN; d < days; d += 0.01) for (const id of EVENTS) {
    const h = eventAt(id, d);
    if (h && out[id].at(-1)?.n !== h.n) out[id].push(h);
  }
  return out;
}
const DAYS = 400, all = log(DAYS);

it('amène chaque chose une première fois dans les quatre premiers jours, et rien au réveil', () => {
  for (const id of EVENTS) {
    expect(eventAt(id, DAWN)).toBeNull();
    expect(all[id][0].from, id).toBeLessThan(4);
  }
});

it('annonce toujours avant d’arriver, et ne traîne pas', () => {
  for (const id of EVENTS) for (const h of all[id]) {
    // Trente secondes de jeu au moins entre le signe et la chose.
    expect((h.from - h.omen) * 1200, `${id} ${h.n}`).toBeGreaterThan(30);
    expect(h.to - h.from).toBeLessThan(2.5);
  }
});

it('surprend : ni tous les jours, ni jamais, et selon la saison', () => {
  for (const id of EVENTS) {
    expect(all[id].length / DAYS, id).toBeGreaterThan(0.12);
    expect(all[id].length / DAYS, id).toBeLessThan(0.75);
    const gaps = new Set(all[id].slice(1).map((h, i) => h.n - all[id][i].n));
    expect(gaps.size, id).toBeGreaterThan(2);
  }
  const during = (id: EventId, season: number) => all[id].filter((h) => Math.floor(h.from / SEASON_DAYS) % 4 === season).length;
  expect(during('etoiles', 1)).toBeGreaterThan(during('etoiles', 2));
  expect(during('banc', 2)).toBeGreaterThan(during('banc', 0));
});

it('respecte le ciel et la mer', () => {
  for (const h of all.echouage) expect(stormAt(h.omen)).toBeGreaterThan(0.6);
  for (const h of all.etoiles) {
    expect(h.from % 1).toBeGreaterThan(0.7);
    expect(stormAt(landing(h))).toBeLessThan(0.3);
  }
  for (const h of all.banc) for (let d = h.omen; d < h.to; d += 0.01) expect(ebbAt(d)).toBe(0);
});

it('retire la mer puis la ramène, sans à-coup', () => {
  let last = 0, top = 0;
  for (let d = 1.9; d < 40; d += 0.0005) {
    const e = ebbAt(d);
    expect(Math.abs(e - last)).toBeLessThan(0.03);
    [last, top] = [e, Math.max(top, e)];
  }
  expect(top).toBe(1);
  const h = all.maree[0];
  expect(ebbAt((h.from + h.to) / 2)).toBe(1);
  expect([flowing(h, h.from), flowing(h, h.to - 0.001)]).toEqual([false, true]);
});

it('fait pleuvoir les étoiles la nuit seulement', () => {
  const h = all.etoiles[0];
  expect(showerAt(h.omen + 0.001)).toBeGreaterThan(0);
  expect(showerAt(landing(h))).toBeGreaterThan(0.9);
  // La pierre attend encore, mais le ciel s'est tu.
  expect(showerAt(h.from + 0.5)).toBe(0);
  expect(eventAt('etoiles', h.from + 0.9)?.n).toBe(h.n);
});

it('rend toujours quelque chose, et le verre poli à chaque caisse', () => {
  for (const h of all.echouage) for (const what of ['caisse', 'tonneau', 'voile'] as const) for (const [id, n] of washedUp(h, what)) expect([!!BASES[id], n > 0]).toEqual([true, true]);
  for (const h of all.echouage) expect(washedUp(h, 'caisse').some(([id]) => id === 'loupe')).toBe(true);
  for (const h of all.maree) expect(new Set(Array.from({ length: HOLES }, (_, i) => JSON.stringify(buried(h, i)))).size).toBe(HOLES);
});

it('un banc s’annonce toujours : jamais sous la pluie, qui retient les oiseaux', () => {
  let n = 0;
  for (let d = 0.5; d < 60; d += 0.01) {
    const h = eventAt('banc', d);
    if (!h || d > h.from + 0.07) continue;
    n++;
    expect(stormAt(d), `jour ${d.toFixed(2)}`).toBeLessThan(0.3);
  }
  expect(n).toBeGreaterThan(30);
});
