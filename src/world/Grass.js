import * as THREE from 'three';
import { BIOMES } from '../config/biomes.js';
import { ARENA } from '../config/arena.js';
import { hash2, smoothstep } from './Noise.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();

/**
 * Capim em volta do jogador: tapetes de capim (grass_1.glb) nos biomas com mato e touceiras de
 * juncos na beira da água. Só existe perto (R m): quando o jogador anda mais que `STEP` m, as
 * posições são refeitas (grade fixa com sorteio por hash → o capim não "muda de lugar").
 */
export class Grass {
  constructor({ terrain, bridges, models }) {
    this.terrain = terrain;
    this.bridges = bridges;
    this.group = new THREE.Group();
    this.group.name = 'grass';
    this.time = { value: 0 };
    this.R = 40; // alcance do capim (m)
    this.STEP = 6;
    this.last = new THREE.Vector2(1e9, 1e9);
    this.w = new Float32Array(BIOMES.length);
    this.tips = BIOMES.map((b) => new THREE.Color(0xffffff).lerp(new THREE.Color(b.grass.tip), 0.6));
    this.layers = [];
    // [modelo, tamanho da grade, máximo, escala]
    for (const [key, cell, max, scale] of [['base', 4.0, 420, 0.42], ['reeds', 6.0, 120, 0.9]]) {
      const pt = models[key];
      if (!pt) continue;
      const mat = pt.material.clone();
      this.sway(mat);
      const mesh = new THREE.InstancedMesh(pt.geometry, mat, max);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // cria o buffer de cor
      this.group.add(mesh);
      this.layers.push({ key, cell, max, scale, mesh });
    }
  }

  /** Vento: a ponta do capim balança. */
  sway(mat) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float sw = max(transformed.y, 0.0);
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29;
          #else
            float ph = 0.0;
          #endif
          transformed.x += sin(uTime * 1.7 + ph + sw * 1.5) * 0.06 * sw;
          transformed.z += cos(uTime * 1.3 + ph * 1.3 + sw * 1.2) * 0.05 * sw;`);
    };
    mat.customProgramCacheKey = () => 'grass-sway';
  }

  update(p, t) {
    this.time.value = t;
    if (Math.hypot(p.x - this.last.x, p.z - this.last.y) < this.STEP) return;
    this.last.set(p.x, p.z);
    for (const L of this.layers) this.fill(L, p);
  }

  fill({ key, cell, max, scale, mesh }, p) {
    const R = this.R * (key === 'reeds' ? 1.1 : 1), t = this.terrain, w = this.w;
    const x0 = Math.floor((p.x - R) / cell), x1 = Math.floor((p.x + R) / cell);
    const z0 = Math.floor((p.z - R) / cell), z1 = Math.floor((p.z + R) / cell);
    const col = new THREE.Color();
    let n = 0;
    for (let cz = z0; cz <= z1 && n < max; cz++) {
      for (let cx = x0; cx <= x1 && n < max; cx++) {
        const x = (cx + 0.15 + 0.7 * hash2(cx, cz, 11)) * cell, z = (cz + 0.15 + 0.7 * hash2(cx, cz, 23)) * cell;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > R) continue;
        if (Math.hypot(x, z) > ARENA.radius + 6) continue;
        if (Math.hypot(x, z) < 31) continue; // ilha da Cornucópia fica limpa
        const h = t.heightAt(x, z);
        if (h < 0.35 || t.slopeAt(x, z) > 0.9 || h > 140) continue;
        if (this.bridges && this.bridges.distanceTo(x, z) < 3.5) continue;
        let chance;
        if (key === 'reeds') {
          // só na beira: terra baixa com água por perto
          if (h > 1.1) continue;
          let wet = false;
          for (const [ox, oz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (t.heightAt(x + ox, z + oz) < -0.1) { wet = true; break; }
          if (!wet) continue;
          chance = 0.75;
        } else {
          t.weightsAt(x, z, w);
          chance = 0;
          for (let i = 0; i < w.length; i++) chance += w[i] * BIOMES[i].grass.density;
          chance = Math.min(1, chance * 1.15);
        }
        if (hash2(cx, cz, 37) > chance) continue;
        const fade = smoothstep(R, R - 12, d);
        const s = scale * (0.8 + 0.5 * hash2(cx, cz, 53)) * fade;
        if (s < 0.05) continue;
        M.compose(V.set(x, h - 0.03, z), Q.setFromEuler(E.set(0, hash2(cx, cz, 71) * 6.283, 0)), S.set(s, s * (0.85 + 0.3 * hash2(cx, cz, 89)), s));
        mesh.setMatrixAt(n, M);
        if (key === 'base') { t.weightsAt(x, z, w); col.setRGB(0, 0, 0); for (let i = 0; i < w.length; i++) { col.r += this.tips[i].r * w[i]; col.g += this.tips[i].g * w[i]; col.b += this.tips[i].b * w[i]; } col.multiplyScalar(0.85 + 0.3 * hash2(cx, cz, 97)); }
        else col.setRGB(1, 1, 1).multiplyScalar(0.9 + 0.2 * hash2(cx, cz, 97));
        mesh.setColorAt(n, col);
        n++;
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
