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
  // Feitas em código (sem arquivo): espadão de duas mãos e espada com escudo redondo.
  gsword: { build: () => buildSword({ blade: 1.2, width: 0.075, grip: 0.3, guard: 0.34 }), label: 'ESPADÃO', strike: [0.35, 1.3] },
  // Espada: "(FREE) Turkish fantasy sword" (Joan LP, CC-BY 4.0). Escudo: "Apollo's shield" (rubenve, CC-BY 4.0).
  sword: { file: 'sword', label: 'ESPADA E ESCUDO', length: 0.98, headSign: +1, grip: 0.1, strike: [0.25, 0.8], shield: true },
};

const steel = () => new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.7, roughness: 0.32 });
const leather = () => new THREE.MeshStandardMaterial({ color: 0x4a2f1c, metalness: 0, roughness: 0.85 });
const brass = () => new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 0.65, roughness: 0.4 });

/** Espada: lâmina para +Y a partir da guarda, cabo para baixo; a mão fica na origem. */
function buildSword({ blade, width, grip, guard }) {
  const g = new THREE.Group();
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  const st = steel();
  add(new THREE.BoxGeometry(width, blade, 0.012), st, 0.06 + blade / 2);
  const tip = add(new THREE.ConeGeometry(width * 0.72, width * 1.6, 4), st, 0.06 + blade + width * 0.8);
  tip.rotation.y = Math.PI / 4; tip.scale.z = 0.17;
  add(new THREE.BoxGeometry(0.012, blade * 0.85, 0.016), st, 0.06 + blade * 0.45); // nervura do meio
  add(new THREE.BoxGeometry(guard, 0.035, 0.05), brass(), 0.045);
  add(new THREE.CylinderGeometry(0.017, 0.019, grip + 0.08, 10), leather(), 0.03 - (grip + 0.08) / 2);
  add(new THREE.SphereGeometry(0.03, 12, 8), brass(), -grip - 0.06);
  return g;
}

/** Escudo redondo de madeira com aro e bossa de metal; a frente olha para +Z, a alça na origem. */
export function buildShield() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.8 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.035, 32), wood);
  disc.rotation.x = Math.PI / 2; disc.position.z = 0.06; g.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.018, 8, 40), steel()); rim.position.z = 0.06; g.add(rim);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), steel());
  boss.rotation.x = Math.PI / 2; boss.position.z = 0.078; g.add(boss);
  for (const a of [0, 1, 2, 3]) { // faixas de metal
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.006), brass());
    band.rotation.z = a * Math.PI / 4; band.position.z = 0.08; g.add(band);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Carrega os modelos: devolve { tipo: { geometry, material } } com a mão em (0,0,0) e a cabeça em +Y. */
export async function loadWeaponModels() {
  const loader = new GLTFLoader();
  const out = {};
  const shieldJob = loader.parseAsync(await fetchBinary(`${base}shield.glb`), base).then((gltf) => {
    // Escudo: frente (lado abaulado) para +Z, costas na origem (onde fica o braço), 0,64 m de diâmetro.
    let mesh = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    const g = mesh.geometry.clone();
    g.computeBoundingBox();
    const b = g.boundingBox, k = 0.64 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y);
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
    g.scale(k, k, k);
    g.translate(0, 0, 0.03);
    // O modelo vem como metal puro (metalness 1): sem mapa de ambiente na cena, metal puro fica preto.
    const mat = mesh.material.clone();
    mat.metalness = 0.35; mat.roughness = Math.max(mat.roughness ?? 0.6, 0.55);
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    out.shield = { object: m };
  }).catch((e) => console.warn('Escudo indisponível', e));
  await Promise.all(Object.entries(WEAPONS).map(async ([type, w]) => {
    if (w.build) { out[type] = { object: w.build() }; return; }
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
  await shieldJob;
  return out;
}

/** Cria o objeto 3D de uma arma (cabeça para +Y, mão na origem). */
export function makeWeaponMesh(models, type) {
  const m = models?.[type];
  if (!m) return null;
  const mesh = m.object ? m.object.clone() : new THREE.Mesh(m.geometry, m.material);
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

/**
 * Lanças arremessadas: voam com gravidade, apontando para onde vão; acertam quem estiver no caminho
 * (teste do trecho percorrido no quadro contra o corpo de cada lutador) ou cravam no chão.
 * Depois viram pickup no lugar onde pararam.
 */
export class SpearThrows {
  constructor({ scene, models, pickups, terrain, barrier }) {
    Object.assign(this, { scene, models, pickups, terrain, barrier });
    this.list = [];
  }

  /** Lança sai de `from` na direção `dir` (normalizada), a `speed` m/s. */
  launch(thrower, from, dir, speed = 26) {
    const mesh = makeWeaponMesh(this.models, 'trident');
    if (!mesh) return;
    this.scene.add(mesh);
    this.list.push({ thrower, mesh, pos: from.clone(), vel: dir.clone().multiplyScalar(speed), t: 0, state: 'fly', stuck: 0 });
  }

  update(dt, fighters) {
    const g = -14, up = new THREE.Vector3(0, 1, 0), tip = new THREE.Vector3(), prev = new THREE.Vector3();
    for (const s of this.list) {
      if (s.state === 'stuck') { // cravada: depois de um instante vira pickup
        s.stuck += dt;
        if (s.stuck > 0.6) { this.scene.remove(s.mesh); this.pickups.spawn('trident', s.pos.x, s.pos.z); s.state = 'done'; }
        continue;
      }
      if (s.state !== 'fly') continue;
      s.t += dt;
      prev.copy(s.pos);
      s.vel.y += g * dt;
      s.pos.addScaledVector(s.vel, dt);
      const dir = s.vel.clone().normalize();
      // acerto: a ponta (1,2 m à frente da mão) passou por algum corpo neste quadro?
      for (const f of fighters) {
        if (f === s.thrower && s.t < 0.3) continue;
        if (!f.alive || f.fin) continue;
        tip.copy(s.pos).addScaledVector(dir, 1.15);
        const from = prev.clone().addScaledVector(dir, 1.15);
        const hit = f.sweepHit?.(from, tip, 0.12);
        if (hit) {
          f.receiveHit(s.thrower, 30, { weapon: 'trident', head: hit.y - f.pos.y > 1.4, point: hit, strength: 1.8, push: 4 });
          this.scene.remove(s.mesh); s.state = 'done';
          const a = Math.random() * Math.PI * 2;
          this.pickups.spawn('trident', f.pos.x + Math.sin(a) * 0.9, f.pos.z + Math.cos(a) * 0.9);
          break;
        }
      }
      if (s.state !== 'fly') continue;
      // chão: crava com a ponta para baixo; fora da arena: o campo de força derruba ali mesmo
      const gy = this.terrain.heightAt(s.pos.x, s.pos.z);
      const out = this.barrier && this.barrier.distanceTo(s.pos.x, s.pos.z) < 0.5;
      if (s.pos.y + dir.y * 1.15 <= gy + 0.05 || out || s.t > 4) {
        if (out) { const r = Math.hypot(s.pos.x, s.pos.z) || 1, k = (r - 1.5) / r; s.pos.x *= k; s.pos.z *= k; }
        s.pos.y = gy + 0.6; s.state = 'stuck';
      }
      s.mesh.position.copy(s.pos);
      s.mesh.quaternion.setFromUnitVectors(up, dir); // a ponta (+Y do modelo) aponta para onde voa
    }
    this.list = this.list.filter((s) => s.state !== 'done');
  }
}
