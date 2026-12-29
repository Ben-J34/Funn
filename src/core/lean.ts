/** Ce dont le jeu se passe quand la machine peine encore à la finesse la plus basse : ombres moins souvent refaites, herbe plus rare, bêtes moins loin. */
const LEAN = [{ shadow: 0, sparse: 1, life: 1 }, { shadow: 1, sparse: 0.75, life: 0.8 }, { shadow: 2, sparse: 0.5, life: 0.65 }];
export const LEANEST = LEAN.length - 1;
/** Allègement en cours, lu à chaque image. */
export const lean = { level: 0, ...LEAN[0] };
export const setLean = (level: number): void => void Object.assign(lean, { level, ...LEAN[level] });
