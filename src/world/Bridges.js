import * as THREE from 'three';

/** Largura do tabuleiro (m) e quanto ele sobe no meio (arco). Pontes pequenas: só cruzam o lago. */
const DECK_WIDTH = 3;
const ARCH = 0.8;
const COUNT = 4;

/**
 * Pontes de madeira que ligam a ilha da Cornucópia à margem do lago, em cruz.
 * Os pontos de início e fim são achados onde o terreno sai da água. Também informa a altura
 * do tabuleiro (para o jogador andar em cima) e cria os corrimãos como colisão.
 */
export class Bridges {
  constructor(terrain, lake) {
    this.terrain = terrain;
    this.list = [];
    for (let k = 0; k < COUNT; k++) {
      const a = ((k + 0.5) / COUNT) * Math.PI * 2;
      const dir = { x: Math.cos(a), z: Math.sin(a) };
      const at = (r) => ({ x: lake.x + dir.x * r, z: lake.z + dir.z * r });
      // Borda da ilha: último ponto seco indo para fora.
      let r0 = 4;
      while (r0 < lake.R && terrain.heightAt(at(r0).x, at(r0).z) > 1.6) r0 += 1;
      let r1 = r0 + 8;
      while (r1 < lake.R + 120 && terrain.heightAt(at(r1).x, at(r1).z) < 1.6) r1 += 1;
      r0 -= 2.5; r1 += 3;
      const a0 = at(r0), a1 = at(r1);
      this.list.push({
        angle: a, ax: a0.x, az: a0.z, bx: a1.x, bz: a1.z, dir, length: r1 - r0,
        h0: terrain.heightAt(a0.x, a0.z), h1: terrain.heightAt(a1.x, a1.z),
      });
    }
  }

  deckHeight(b, t) {
    return b.h0 + (b.h1 - b.h0) * t + Math.sin(t * Math.PI) * ARCH + 0.3;
  }

  project(b, x, z) {
    const abx = b.bx - b.ax, abz = b.bz - b.az, len2 = abx * abx + abz * abz;
    const t = ((x - b.ax) * abx + (z - b.az) * abz) / len2;
    if (t < 0 || t > 1) return null;
    const px = b.ax + abx * t - x, pz = b.az + abz * t - z;
    return px * px + pz * pz > (DECK_WIDTH / 2) ** 2 ? null : t;
  }

  /** Altura do tabuleiro em (x, z), ou null se não há ponte ali. */
  deckHeightAt(x, z) {
    for (const b of this.list) {
      const t = this.project(b, x, z);
      if (t !== null) return this.deckHeight(b, t);
    }
    return null;
  }

  /** Distância até a ponte mais próxima (para não plantar árvores nas cabeceiras). */
  distanceTo(x, z) {
    let best = Infinity;
    for (const b of this.list) {
      const abx = b.bx - b.ax, abz = b.bz - b.az;
      const t = Math.max(0, Math.min(1, ((x - b.ax) * abx + (z - b.az) * abz) / (abx * abx + abz * abz)));
      best = Math.min(best, Math.hypot(b.ax + abx * t - x, b.az + abz * t - z));
    }
    return best;
  }

  build(collisions) {
    const group = new THREE.Group();
    group.name = 'bridges';
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 0.95 });
    const plankG = new THREE.BoxGeometry(DECK_WIDTH, 0.1, 0.26);
    const postG = new THREE.BoxGeometry(0.14, 1.05, 0.14);
    const railG = new THREE.BoxGeometry(0.09, 0.09, 1);
    const pileG = new THREE.CylinderGeometry(0.2, 0.24, 1, 8);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const put = (mesh, i, x, y, z, ry, rx = 0, sx = 1, sy = 1, sz = 1) => {
      m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, 0, 'YXZ')), s.set(sx, sy, sz));
      mesh.setMatrixAt(i, m);
    };

    for (const b of this.list) {
      const rot = Math.atan2(b.bx - b.ax, b.bz - b.az);
      const sideX = Math.cos(rot), sideZ = -Math.sin(rot);
      const lerpP = (t) => [b.ax + (b.bx - b.ax) * t, b.az + (b.bz - b.az) * t];
      const nPlank = Math.ceil(b.length / 0.3), nSeg = Math.ceil(b.length / 3);
      const planks = new THREE.InstancedMesh(plankG, wood, nPlank + 1);
      const posts = new THREE.InstancedMesh(postG, dark, (nSeg + 1) * 2);
      const rails = new THREE.InstancedMesh(railG, wood, nSeg * 4);
      const piles = new THREE.InstancedMesh(pileG, dark, (nSeg + 1) * 2);
      let ip = 0, nr = 0, npile = 0;
      for (let i = 0; i <= nPlank; i++) {
        const t = i / nPlank, [x, z] = lerpP(t), y = this.deckHeight(b, t) - 0.05;
        const t2 = Math.min(1, t + 1 / nPlank);
        const slope = Math.atan2(this.deckHeight(b, t2) - this.deckHeight(b, t), b.length / nPlank);
        put(planks, i, x, y, z, rot, -slope);
      }
      for (let i = 0; i <= nSeg; i++) {
        const t = i / nSeg, [x, z] = lerpP(t), y = this.deckHeight(b, t);
        for (const side of [-1, 1]) {
          const off = DECK_WIDTH / 2 - 0.08;
          const px = x + sideX * side * off, pz = z + sideZ * side * off;
          put(posts, ip++, px, y + 0.5, pz, rot);
          const ground = this.terrain.heightAt(px, pz);
          if (ground < y - 1) { const len = y - 0.2 - (ground - 1); put(piles, npile++, px, y - 0.2 - len / 2, pz, 0, 0, 1, len, 1); }
          if (i < nSeg) {
            const t2 = (i + 1) / nSeg, y2 = this.deckHeight(b, t2), segLen = b.length / nSeg;
            const [mx0, mz0] = lerpP((t + t2) / 2);
            const mx = mx0 + sideX * side * off, mz = mz0 + sideZ * side * off, my = (y + y2) / 2, tilt = Math.atan2(y2 - y, segLen);
            put(rails, nr++, mx, my + 0.95, mz, rot, -tilt, 1, 1, segLen);
            put(rails, nr++, mx, my + 0.55, mz, rot, -tilt, 1, 1, segLen);
          }
        }
      }
      posts.count = ip; rails.count = nr; piles.count = npile;
      for (const mesh of [planks, posts, rails, piles]) { mesh.castShadow = true; mesh.receiveShadow = true; mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; group.add(mesh); }
      // Corrimãos sólidos (só o trecho sobre a água).
      for (const side of [-1, 1]) {
        const off = DECK_WIDTH / 2 + 0.1;
        collisions.addWall(
          b.ax + (b.bx - b.ax) * 0.08 + sideX * side * off, b.az + (b.bz - b.az) * 0.08 + sideZ * side * off,
          b.ax + (b.bx - b.ax) * 0.92 + sideX * side * off, b.az + (b.bz - b.az) * 0.92 + sideZ * side * off, 0.3, 'bridge-rail');
      }
    }
    this.group = group;
    return group;
  }
}
