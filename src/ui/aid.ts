import { read } from '../survival/save';

/** Combien d'indices au plus par création, au choix du joueur ; `Infinity` les donne tous. */
export const AIDS = [0, 1, 2, 3, Infinity];
export const AID_KEY = 'funn.aide';
export const readAid = (): number => {
  const text = read(AID_KEY), n = text === null || text === 'tous' ? Infinity : Number(text);
  return AIDS.includes(n) ? n : Infinity;
};
