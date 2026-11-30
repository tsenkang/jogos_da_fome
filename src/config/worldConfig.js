/**
 * Configuração global do mundo — versão ARENA (Jogos Vorazes).
 *
 * ESCALA: 1 unidade do Three.js = 1 metro.
 * O mapa antigo tinha 4096 m x 2304 m (≈ 9,4 milhões de m²). A arena agora é
 * um quadrado de 640 m x 640 m e a parte jogável é um CÍRCULO de 270 m de raio
 * (ver ARENA em arena.js) — cerca de 2,4 % da área anterior.
 *
 * Eixos: x = oeste → leste, z = norte → sul (o topo da imagem é o norte).
 * Coordenadas normalizadas (u, v) = posição na imagem de 0 a 1.
 */
export const WORLD = {
  width: 640,
  depth: 640,
  // Resolução da malha do terreno (1,6 m entre vértices).
  segmentsX: 400,
  segmentsZ: 400,
  waterLevel: 0,
  seed: 20240611,
  // Lago central + ilha (onde pode ficar a Cornucópia).
  lake: { u: 0.5, v: 0.5, radius: 62, islandRadius: 36, plain: 70 },
  // Quanto a faixa de praia/mar da borda encolheu em relação ao mapa grande.
  coastScale: 0.22,
  // Altura extra das montanhas do norte (era 280 no mapa grande).
  taigaPeak: 60,
  // Sem falésias do litoral norte (era do mapa antigo).
  northCliffs: null,
};

export const REFERENCE_MAP = {
  imageUrl: `${(import.meta.env?.BASE_URL ?? '/')}assets/maps/continente-referencia.png`,
};

export const PLAYER = {
  height: 1.8,
  radius: 0.4,
  walkSpeed: 2.0, // m/s (andar: animação Standard Walk)
  sprintMultiplier: 2.7, // Shift = correr (animação Running)
  swimSpeed: 2.2,
  jumpSpeed: 5.4,
  gravity: -18,
};

export const RENDER = {
  far: 2600,
  shadowMapSize: 2048,
  shadowRange: 90,
  treeViewDistance: 520,
};

export function uvToWorld(u, v) {
  return { x: (u - 0.5) * WORLD.width, z: (v - 0.5) * WORLD.depth };
}

export function worldToUv(x, z) {
  return { u: x / WORLD.width + 0.5, v: z / WORLD.depth + 0.5 };
}
