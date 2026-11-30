import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD } from '../config/worldConfig.js';
import { BIOMES } from '../config/biomes.js';
import { ARENA } from '../config/arena.js';
import { mulberry32 } from './Noise.js';
import { yieldToBrowser } from './yieldToBrowser.js';

/** Fator sobre as densidades dos biomas: os modelos novos são bem mais pesados que os simples. */
const DENSITY = 0.7;
const SPACING = 8;
/** Bloco de recorte (m), alcance das árvores / plantas pequenas (m) e até onde as árvores projetam sombra (m). */
const CELL = 100, VIEW = 430, SMALL_VIEW = 150, SHADOW_VIEW = 75;
const SMALL = new Set(['bush', 'shrub', 'dryShrub', 'banana', 'rock', 'camelthorn']); // 1 candidato a cada 64 m²
const SNOW_LINE = 150;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

/** Adiciona uma peça colorida (cor por vértice) à lista. */
function part(list, geo, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  M.compose(V.set(...pos), Q.setFromEuler(E.set(...rot)), S.set(...scale));
  g.applyMatrix4(M);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  list.push(g);
}
const cyl = (r0, r1, h, seg = 7) => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0);
const cone = (r, h, seg = 7) => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0);
const blob = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);

/** Cada tipo: geometria única, raio do tronco (colisão) e tamanho típico. */
const BUILDERS = {
  acacia() {
    const p = [];
    part(p, cyl(0.3, 0.18, 4.6, 6), 0x6b5236, { rot: [0, 0, 0.08] });
    part(p, blob(1, 1), 0x7c8a3c, { pos: [0.3, 5.1, 0], scale: [4.4, 0.9, 4.4] });
    part(p, blob(1, 1), 0x8a9645, { pos: [-1.2, 4.6, 0.8], scale: [2.4, 0.6, 2.4] });
    return { geo: p, trunk: 0.35 };
  },
  baobab() {
    const p = [];
    part(p, cyl(1.9, 1.35, 8.5, 10), 0x8b7a63);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      part(p, cyl(0.38, 0.12, 4, 5), 0x7d6c56, { pos: [Math.cos(a) * 0.7, 8.2, Math.sin(a) * 0.7], rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
      part(p, blob(1, 1), 0x6f8a3a, { pos: [Math.cos(a) * 2.6, 11.4, Math.sin(a) * 2.6], scale: [1.7, 0.8, 1.7] });
    }
    return { geo: p, trunk: 1.8 };
  },
  shrub() { const p = []; part(p, blob(1, 1), 0x6f7d3a, { pos: [0, 0.55, 0], scale: [1.1, 0.75, 1.1] }); part(p, blob(1, 1), 0x7f8c44, { pos: [0.7, 0.4, 0.3], scale: [0.7, 0.55, 0.7] }); return { geo: p, trunk: 0 }; },
  dryShrub() { const p = []; part(p, blob(1, 0), 0x9a8449, { pos: [0, 0.4, 0], scale: [0.9, 0.55, 0.9] }); part(p, blob(1, 0), 0xa8935a, { pos: [0.5, 0.3, 0.2], scale: [0.55, 0.4, 0.55] }); return { geo: p, trunk: 0 }; },
  camelthorn() { const p = []; part(p, cyl(0.18, 0.1, 2.4, 5), 0x5d4a33); part(p, blob(1, 1), 0x7d8a4a, { pos: [0, 2.8, 0], scale: [2, 1, 2] }); return { geo: p, trunk: 0.25 }; },
  bush() { const p = []; part(p, blob(1, 1), 0x2f6a2a, { pos: [0, 0.8, 0], scale: [1.3, 0.95, 1.3] }); part(p, blob(1, 1), 0x3d7c33, { pos: [0.8, 0.6, -0.3], scale: [0.8, 0.7, 0.8] }); return { geo: p, trunk: 0 }; },
  rock() {
    const p = [];
    const g = new THREE.DodecahedronGeometry(1, 0);
    const pa = g.attributes.position;
    const rnd = mulberry32(7);
    for (let i = 0; i < pa.count; i++) pa.setXYZ(i, pa.getX(i) * (0.82 + rnd() * 0.35), pa.getY(i) * (0.7 + rnd() * 0.3), pa.getZ(i) * (0.82 + rnd() * 0.35));
    part(p, g, 0xa0a0a0, { pos: [0, 0.35, 0], scale: [1.3, 0.9, 1.1] });
    return { geo: p, trunk: 1.1, rock: true };
  },
  spruce() {
    const p = [];
    part(p, cyl(0.28, 0.2, 2.2, 6), 0x4a3a2a);
    for (let i = 0; i < 5; i++) part(p, cone(2.6 - i * 0.42, 3.2, 8), i % 2 ? 0x24452c : 0x2c5233, { pos: [0, 1.6 + i * 2.0, 0] });
    return { geo: p, trunk: 0.3 };
  },
  pine() {
    const p = [];
    part(p, cyl(0.3, 0.2, 9, 6), 0x6a4a30);
    part(p, cone(2.4, 4, 8), 0x2f5a30, { pos: [0, 7.4, 0] });
    part(p, cone(1.8, 3.2, 8), 0x386636, { pos: [0, 9.6, 0] });
    return { geo: p, trunk: 0.35 };
  },
  palm() {
    const p = [];
    part(p, cyl(0.28, 0.16, 8, 6), 0x8a6d46, { rot: [0.06, 0, 0.1] });
    for (let i = 0; i < 7; i++) {
      const a = i * (Math.PI * 2 / 7);
      part(p, new THREE.BoxGeometry(0.5, 0.06, 3.6), 0x3d7a34, { pos: [Math.cos(a) * 1.6 + 0.4, 8.0, Math.sin(a) * 1.6], rot: [0, -a + Math.PI / 2, 0.0], scale: [1, 1, 1] });
    }
    return { geo: p, trunk: 0.3 };
  },
  broadleaf() {
    const p = [];
    part(p, cyl(0.45, 0.28, 6, 7), 0x5b4531);
    part(p, blob(1, 1), 0x2f6a2a, { pos: [0, 8, 0], scale: [3.4, 3, 3.4] });
    part(p, blob(1, 1), 0x3a7a32, { pos: [1.6, 6.8, 0.8], scale: [2.2, 1.9, 2.2] });
    part(p, blob(1, 1), 0x2a5c26, { pos: [-1.5, 7, -1], scale: [2.3, 2, 2.3] });
    return { geo: p, trunk: 0.5 };
  },
  banana() {
    const p = [];
    part(p, cyl(0.28, 0.2, 3.2, 6), 0x7a8a45);
    for (let i = 0; i < 6; i++) { const a = i * 1.05; part(p, new THREE.BoxGeometry(0.9, 0.05, 3.2), 0x4f9a3a, { pos: [Math.cos(a) * 1.3, 3.5, Math.sin(a) * 1.3], rot: [0, -a + Math.PI / 2, 0.25] }); }
    return { geo: p, trunk: 0.3 };
  },
  kapok() {
    const p = [];
    part(p, cyl(1.5, 0.7, 20, 9), 0x6a5a48);
    for (let i = 0; i < 4; i++) { const a = i * 1.57; part(p, new THREE.BoxGeometry(0.4, 4.5, 2.2), 0x6a5a48, { pos: [Math.cos(a) * 1.2, 2.2, Math.sin(a) * 1.2], rot: [0, -a, 0] }); }
    part(p, blob(1, 1), 0x24602a, { pos: [0, 22, 0], scale: [7.5, 3.8, 7.5] });
    part(p, blob(1, 1), 0x2c6e30, { pos: [4, 20, 2], scale: [4.5, 2.6, 4.5] });
    part(p, blob(1, 1), 0x1f5524, { pos: [-4, 20.5, -2], scale: [4.6, 2.8, 4.6] });
    return { geo: p, trunk: 1.4 };
  },
  blackTree() {
    const p = [];
    part(p, cyl(0.4, 0.2, 7, 6), 0x1c1a1c, { rot: [0, 0, 0.1] });
    part(p, cone(2.6, 6, 6), 0x182026, { pos: [0.6, 5.5, 0] });
    part(p, cone(1.8, 4.2, 6), 0x1d2a30, { pos: [0.6, 9, 0] });
    return { geo: p, trunk: 0.45 };
  },
  deadTree() {
    const p = [];
    part(p, cyl(0.38, 0.12, 8, 5), 0x3a3430, { rot: [0, 0, 0.05] });
    for (let i = 0; i < 4; i++) { const a = i * 1.7; part(p, cyl(0.14, 0.04, 3.2, 4), 0x3a3430, { pos: [0, 4.5 + i * 0.9, 0], rot: [Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9] }); }
    return { geo: p, trunk: 0.4 };
  },
};

const ROCK_TINT = {
  savana: 0xa89a84, taiga: 0x9a9890, deserto: 0xc9a275, kalahari: 0xa8603a,
  tropical: 0x7a776a, equatorial: 0x6e6c60, preta: 0x45484a,
};

/**
 * Árvores, arbustos e rochas por bioma, só dentro da arena (+ uma margem):
 * um InstancedMesh por tipo. Troncos grossos e pedras viram colisão.
 */
export class Vegetation {
  constructor({ terrain, generator, collisions, models = null, bridges = null }) {
    this.bridges = bridges;
    this.models = models;
    this.terrain = terrain;
    this.gen = generator;
    this.collisions = collisions;
    this.group = new THREE.Group();
    this.group.name = 'vegetation';
    this.count = 0;
    this.meshes = [];
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
  }

  async build(onProgress) {
    const rnd = mulberry32(WORLD.seed ^ 0x5eed);
    const w = new Float32Array(BIOMES.length);
    const R = ARENA.radius + 40;
    const built = {};
    const get = (t) => (built[t] ??= (() => {
      const b = BUILDERS[t]();
      if (this.models?.[t]) { b.variants = this.models[t].variants; b.trunk = this.models[t].trunk; b.rock = t === 'rock'; }
      return { ...b, geometry: mergeGeometries(b.geo, false), items: [] };
    })());

    const tables = BIOMES.map((b) => {
      const total = b.vegetation.reduce((s, v) => s + v.density, 0);
      let acc = 0;
      return { chance: Math.min(1, total / 100 * (SPACING * SPACING) / 100), entries: b.vegetation.map((v) => ({ ...v, cum: (acc += v.density / total) })) };
    });
    // Densidade por hectare → chance por candidato (1 candidato por SPACING² m²).
    const perCandidate = (SPACING * SPACING) / 10000 * DENSITY;
    tables.forEach((t, i) => { t.chance = Math.min(1, BIOMES[i].vegetation.reduce((s, v) => s + v.density, 0) * perCandidate); });

    let row = 0;
    for (let z = -R; z < R; z += SPACING) {
      for (let x = -R; x < R; x += SPACING) {
        const px = x + rnd() * SPACING, pz = z + rnd() * SPACING;
        if (Math.hypot(px, pz) > R) continue;
        this.terrain.weightsAt(px, pz, w);
        let r = rnd(), bi = 0;
        for (; bi < w.length - 1; bi++) { r -= w[bi]; if (r <= 0) break; }
        const table = tables[bi];
        if (rnd() > table.chance) continue;
        const pick = rnd();
        const spec = table.entries.find((en) => pick <= en.cum) ?? table.entries.at(-1);
        const h = this.terrain.heightAt(px, pz);
        const isRock = spec.type === 'rock';
        if (h < 0.9) continue;
        if (!isRock && this.terrain.slopeAt(px, pz) > 0.85) continue;
        if (h > SNOW_LINE + 60 && !isRock) continue;
        if (h > SNOW_LINE && !isRock && spec.type !== 'spruce' && spec.type !== 'pine') continue;
        if (spec.nearWater && h > 6 && this.gen.distanceToRiver(px, pz) > 80) continue;
        // Deixa a ilha do centro e a beira do lago limpas (futura Cornucópia).
        if (Math.hypot(px, pz) < WORLD.lake.islandRadius + 16) continue;
        if (this.bridges && this.bridges.distanceTo(px, pz) < 5) continue; // cabeceiras das pontes livres
        const s = isRock ? 0.6 + rnd() ** 2 * 2.6 : 0.8 + rnd() * 0.5;
        const entry = get(spec.type);
        const variant = entry.variants ? Math.floor(rnd() * entry.variants.length) : -1;
        entry.items.push({ variant, x: px, y: h - 0.15, z: pz, s, ry: rnd() * 6.283, tint: isRock ? ROCK_TINT[BIOMES[bi].id] : 0xffffff, bi, v: 0.85 + rnd() * 0.3 });
      }
      if (++row % 8 === 0) { onProgress?.((z + R) / (2 * R)); await yieldToBrowser(); }
    }

    const col = new THREE.Color();
    const mats = this.models?.materials;
    for (const [type, e] of Object.entries(built)) {
      if (!e.items.length) continue;
      if (e.variants) {
        // Modelos GLB das espécies. Cada variante é dividida em blocos de CELL m: o recorte da câmera
        // e a sombra funcionam por bloco, e `update()` liga/desliga bloco e sombra pela distância.
        const small = SMALL.has(type);
        e.variants.forEach((v, vi) => {
          const cells = new Map();
          for (const it of e.items) {
            if (it.variant !== vi) continue;
            const key = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(it);
          }
          for (const items of cells.values()) {
            v.parts.forEach((pt, pi) => {
              const mesh = new THREE.InstancedMesh(pt.geometry, pt.material, items.length);
              mesh.castShadow = false; // só os blocos perto ligam a sombra (update)
              mesh.receiveShadow = !pt.leaf;
              items.forEach((it, i) => {
                M.compose(V.set(it.x, it.y, it.z), Q.setFromEuler(E.set(0, it.ry, 0)), S.set(it.s, it.s, it.s));
                mesh.setMatrixAt(i, M);
                if (pi === 0 && e.trunk > 0) this.collisions?.addCircle(it.x, it.z, e.trunk * it.s, type);
              });
              mesh.computeBoundingSphere();
              mesh.userData.maxDist = small ? SMALL_VIEW : VIEW;
              mesh.userData.shadow = !small;
              this.meshes.push(mesh);
              this.group.add(mesh);
            });
          }
          this.count += e.items.filter((it) => it.variant === vi).length;
        });
        continue;
      }
      const mesh = new THREE.InstancedMesh(e.geometry, this.material, e.items.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `veg-${type}`;
      e.items.forEach((it, i) => {
        M.compose(V.set(it.x, it.y, it.z), Q.setFromEuler(E.set(0, it.ry, 0)), S.set(it.s, it.s * (e.rock ? 0.8 : 1), it.s));
        mesh.setMatrixAt(i, M);
        col.set(it.tint).multiplyScalar(it.v);
        mesh.setColorAt(i, col);
        if (e.trunk > 0 && this.collisions) this.collisions.addCircle(it.x, it.z, e.trunk * it.s, type);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      this.count += e.items.length;
    }
  }

  /** A cada quadro: some o que está longe e deixa só as árvores perto projetarem sombra. */
  update(p) {
    for (const m of this.meshes) {
      const bs = m.boundingSphere;
      const d = Math.hypot(bs.center.x - p.x, bs.center.z - p.z) - bs.radius;
      const vis = d < m.userData.maxDist;
      if (m.visible !== vis) m.visible = vis;
      const sh = vis && m.userData.shadow && d < SHADOW_VIEW;
      if (m.castShadow !== sh) m.castShadow = sh;
    }
  }
}
