/**
 * Relevo extra (cordilheiras e mesas) em (u, v) da imagem, já reduzido para a arena menor.
 *   range { points, width (m), height (m), seed }   cordilheira
 *   mesa  { u, v, radius (m), height (m), seed }    planalto de paredões íngremes
 * (Sem construções, vilas ou marcos: tudo isso foi removido.)
 */
export const RELIEF = [
  { type: 'range', points: [[0.2, 0.76], [0.26, 0.82], [0.33, 0.85]], width: 50, height: 70, seed: 1 },
  { type: 'range', points: [[0.7, 0.8], [0.76, 0.76], [0.82, 0.72]], width: 48, height: 62, seed: 3 },
  { type: 'mesa', u: 0.78, v: 0.24, radius: 17, height: 15, seed: 4 },
  { type: 'mesa', u: 0.27, v: 0.7, radius: 15, height: 13, seed: 9 },
];
