import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchBinary } from '../world/binary.js';

const base = `${import.meta.env?.BASE_URL ?? '/'}assets/especies/`;

/**
 * Armas do jogo. `length` = comprimento real (m); `headSign` = de que lado do eixo Z do modelo fica a
 * cabeça/ponta; `grip` = onde se segura (fração do comprimento a partir do cabo); `strike` = trecho (m, a
 * partir da mão) onde está a parte que machuca; `label` = nome na tela.
 */
export const WEAPONS = {
  axe: { file: 'axe', label: 'MACHADO DOURADO', length: 0.95, headSign: +1, grip: 0.28, strike: [0.3, 0.68] },
  trident: { file: 'trident', label: 'TRIDENTE', length: 1.95, headSign: -1, grip: 0.38, strike: [0.85, 1.22] },
};

/** Carrega os modelos: devolve { tipo: { geometry, material } } com a mão em (0,0,0) e a cabeça em +Y. */
export async function loadWeaponModels() {
  const loader = new GLTFLoader();
  const out = {};
  await Promise.all(Object.entries(WEAPONS).map(async ([type, w]) => {
    try {
      const gltf = await loader.parseAsync(await fetchBinary(`${base}${w.file}.glb`), base);
      let mesh = null;
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      const g = mesh.geometry.clone(); // sem as transformações do nó: os eixos que medi são os do próprio modelo
      g.computeBoundingBox();
      const b = g.boundingBox, lo = b.min.z, hi = b.max.z, len = hi - lo;
      // origem na mão (grip), comprimento em metros, cabeça virada para +Y
      const zGrip = w.headSign > 0 ? lo + len * w.grip : hi - len * w.grip;
      g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -zGrip);
      g.scale(w.length / len, w.length / len, w.length / len);
      g.rotateX(w.headSign > 0 ? -Math.PI / 2 : Math.PI / 2);
      const m = mesh.material.clone();
      m.metalness = Math.min(m.metalness ?? 0, 0.35); m.roughness = Math.max(m.roughness ?? 0.6, 0.55);
      out[type] = { geometry: g, material: m };
    } catch (e) { console.warn(`Arma ${type} indisponível`, e); }
  }));
  return out;
}

/** Cria o objeto 3D de uma arma (cabeça para +Y, mão na origem). */
export function makeWeaponMesh(models, type) {
  const m = models?.[type];
  if (!m) return null;
  const mesh = new THREE.Mesh(m.geometry, m.material);
  mesh.castShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

/** Armas no chão: giram devagar com um brilho, para pegar com a tecla T. */
export class WeaponPickups {
  constructor(scene, models, terrain) {
    this.scene = scene; this.models = models; this.terrain = terrain;
    this.items = [];
    this.t = 0;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), grad = x.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,220,130,.85)'); grad.addColorStop(1, 'rgba(255,200,90,0)');
    x.fillStyle = grad; x.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(c);
  }

  spawn(type, x, z, y = null) {
    const mesh = makeWeaponMesh(this.models, type);
    if (!mesh) return null;
    const gy = (y ?? this.terrain.heightAt(x, z)) + 0.55;
    const holder = new THREE.Group();
    mesh.rotation.z = Math.PI / 2 - 0.15; // deitada
    mesh.position.y = 0;
    holder.add(mesh);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    glow.scale.set(2.4, 2.4, 1); glow.position.y = -0.2;
    holder.add(glow);
    holder.position.set(x, gy, z);
    this.scene.add(holder);
    const item = { type, holder, x, z, base: gy, taken: false };
    this.items.push(item);
    return item;
  }

  /** O pickup livre mais perto de (x, z) dentro de r metros. */
  nearest(x, z, r) {
    let best = null, bd = r;
    for (const it of this.items) { if (it.taken) continue; const d = Math.hypot(it.x - x, it.z - z); if (d < bd) { best = it; bd = d; } }
    return best;
  }

  take(item) { item.taken = true; this.scene.remove(item.holder); }

  update(dt) {
    this.t += dt;
    for (const it of this.items) if (!it.taken) { it.holder.rotation.y += dt * 0.9; it.holder.position.y = it.base + Math.sin(this.t * 2 + it.x) * 0.08; }
  }
}
