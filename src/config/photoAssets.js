/** Fotos do chão (do pacote do mapa). O shader divide pela cor média e usa só o detalhe. */
const base = `${import.meta.env?.BASE_URL ?? '/'}assets/textures/`;
export const PHOTO_TEXTURES = {
  ground: { url: `${base}ground_albedo.jpg`, mean: [0.211, 0.165, 0.119] },
  groundNormal: { url: `${base}ground_normal.jpg` },
};
/** Metros cobertos por uma repetição da foto do chão. */
export const GROUND_PHOTO = {
  tileMeters: 4.2,
  normalScale: 1.1,
  strength: { savana: 0.85, taiga: 1, deserto: 0.25, kalahari: 0.4, tropical: 1, equatorial: 1, preta: 1 },
};
