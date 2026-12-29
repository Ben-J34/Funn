import { expect, it } from 'vitest';
import { assemble } from './assemble';
import { bake, heatOf } from './kiln';
import { BASES as B, type Matter } from './matter';
import { lasts } from './wear';

const made = (...p: Matter[]) => assemble(p).item;
const mould = bake(made(B.argile, made(B.silex, B.pierre)))!, cast = (a: Matter, b: Matter) => bake(made(mould, a, b))!;

it('marie les métaux : chaque couple a son nom, son tranchant et sa tenue', () => {
  const copper = cast(B.cuivre, B.cuivre), tin = cast(B.etain, B.etain), bronze = cast(B.cuivre, B.etain), iron = cast(B.ferbrut, B.ferbrut), star = cast(B.astre, B.ferbrut);
  expect(copper.name).toBe('Lame de cuivre');
  expect(bronze.name).toBe('Lame de bronze');
  const grade = (m: Matter) => m.forged!.grade;
  // Deux métaux tendres en font un plus ferme que chacun d'eux.
  expect(grade(bronze)).toBeGreaterThan(Math.max(grade(copper), grade(tin)) * 1.4);
  expect(grade(iron)).toBeGreaterThan(grade(copper));
  expect(grade(star)).toBeGreaterThan(grade(bronze));
  // L'ordre des pièces ne change rien.
  expect(cast(B.etain, B.cuivre).key).toBe(bronze.key);
});

it('l’outil garde le métal de sa lame', () => {
  const cord = made(B.liane, B.liane), axe = made(cast(B.cuivre, B.etain), B.bois, cord), plain = made(cast(B.cuivre, B.cuivre), B.bois, cord);
  expect(axe.name).toBe('Cognée de bronze');
  expect(lasts(axe)).toBeGreaterThan(lasts(plain) * 1.4);
});

it('certaines pierres ne cèdent qu’à un four que l’on attise', () => {
  for (const [ore, metal] of [[B.minerai, B.cuivre], [B.lourde, B.etain]] as const) expect(bake(ore, 1)).toBe(metal);
  for (const [ore, metal] of [[B.rouge, B.ferbrut], [B.etoile, B.astre]] as const) {
    expect(bake(ore, 1)).toBeNull();
    expect(bake(ore, 2)).toBe(metal);
    const pressed = made(mould, metal, metal);
    expect(heatOf(pressed)).toBe(2);
    expect(bake(pressed, 1)).toBeNull();
  }
  // Ce qui se coulait déjà avant les âges se coule encore : fer de l'épave et cuivre, sans soufflet.
  expect(bake(made(mould, B.fer, B.cuivre), 1)).not.toBeNull();
});
