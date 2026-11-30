import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchBinary } from './binary.js';

const base = `${import.meta.env?.BASE_URL ?? '/'}assets/especies/`;

/**
 * Espécies do jogo (GLB do pacote "floresta"): tipo da vegetação → arquivos (variantes).
 * As texturas vêm dentro de cada arquivo; a base de cada planta está em y = 0 (medidas em metros).
 * `trunk` = raio de colisão do tronco (m, antes da escala); 0 = sem colisão.
 */
export const SPECIES = {
  acacia: { files: ['acacia_1', 'acacia_2'], trunk: 0.5 },
  camelthorn: { files: ['camelthorn_3'], trunk: 0.3 },
  baobab: { files: ['baobab'], trunk: 1.9 },
  broadleaf: { files: ['broadleaf_5', 'broadleaf_6', 'broadleaf_8'], trunk: 0.6 },
  kapok: { files: ['kapok_4'], trunk: 1.4 },
  blackTree: { files: ['blackTree_1'], trunk: 0.5 },
  deadTree: { files: ['deadTree_1'], trunk: 0.4 },
  spruce: { files: ['spruce'], trunk: 0.3 },
  pine: { files: ['pine'], trunk: 0.35 },
  palm: { files: ['palm'], trunk: 0.3 },
  banana: { files: ['banana'], trunk: 0 },
  bush: { files: ['bush'], trunk: 0 },
  shrub: { files: ['shrub'], trunk: 0 },
  dryShrub: { files: ['dryShrub'], trunk: 0 },
  rock: { files: ['rock'], trunk: 1.0 },
};

/** Junta as peças (geometria + material) de um GLB já no referencial do arquivo. */
function parts(gltf) {
  const out = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 4;
    out.push({ geometry: g, material: mat, leaf: !!mat.alphaTest || mat.transparent });
  });
  return out;
}

/**
 * Carrega todas as espécies (em paralelo).
 * @returns {Promise<Record<string, { variants: { parts: object[] }[], trunk: number }>>}
 */
export async function loadTreeModels(onProgress) {
  const loader = new GLTFLoader();
  const out = {};
  let done = 0;
  const total = Object.values(SPECIES).reduce((s, e) => s + e.files.length, 0);
  await Promise.all(Object.entries(SPECIES).map(async ([type, spec]) => {
    const variants = [];
    for (const f of spec.files) {
      try {
        const gltf = await loader.parseAsync(await fetchBinary(`${base}${f}.glb`), base);
        variants.push({ parts: parts(gltf) });
      } catch (e) { console.warn(`Espécie ${f} indisponível`, e); }
      onProgress?.(++done / total);
    }
    if (variants.length) out[type] = { variants, trunk: spec.trunk };
  }));
  return out;
}

/** Capim (grass_1.glb): um tapete de capim (`base`) e uma touceira de juncos (`reeds`), com a base em y = 0. */
export async function loadGrassModels() {
  const gltf = await new GLTFLoader().parseAsync(await fetchBinary(`${base}grass_1.glb`), base);
  const all = parts(gltf);
  const find = (re) => all.find((p) => re.test(p.material.name));
  const norm = (pt) => {
    pt.geometry.computeBoundingBox();
    const b = pt.geometry.boundingBox;
    pt.geometry.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    return pt;
  };
  const baseP = find(/base/i), reedsP = find(/reed/i);
  return { base: baseP ? norm(baseP) : null, reeds: reedsP ? norm(reedsP) : null };
}
