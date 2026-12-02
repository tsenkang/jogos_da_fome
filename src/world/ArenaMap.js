import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchBinary } from './binary.js';

/**
 * Mapa "Geonosis Arena" (StrangeUsernames1, Sketchfab, CC-BY 4.0): o chão plano do meio vira o chão do jogo,
 * as arquibancadas e paredões ficam em volta. Medidas tiradas do modelo (unidades dele):
 * centro do chão aberto (cx, cz), altura do chão (floorY) e o menor raio livre (~17 500) → 45 m no jogo.
 */
export const GEONOSIS = { file: 'geonosis.glb', cx: 1563, cz: -4438, floorY: 752, scale: 45 / 17500, radius: 43 };

/** Chão plano (substitui o terreno da ilha): o jogo pergunta a altura, o bioma e a inclinação. */
export class FlatGround {
  heightAt() { return 0; }
  dominantBiome() { return 0; }
  slopeAt() { return 0; }
  weightsAt(x, z, w) { w.fill(0); w[0] = 1; return w; }
}

export async function loadArenaMap(onProgress) {
  const base = `${import.meta.env?.BASE_URL ?? '/'}assets/maps/`;
  onProgress?.(0.1);
  const gltf = await new GLTFLoader().parseAsync(await fetchBinary(base + GEONOSIS.file), base);
  const g = new THREE.Group(), s = GEONOSIS.scale;
  g.add(gltf.scene);
  g.scale.setScalar(s);
  g.position.set(-GEONOSIS.cx * s, -GEONOSIS.floorY * s, -GEONOSIS.cz * s);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true; o.castShadow = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.metalness > 0.6) m.metalness = 0.3; // sem mapa de ambiente, metal puro fica preto
      if (m.map) m.map.anisotropy = 4;
    }
  });
  onProgress?.(1);
  return g;
}
