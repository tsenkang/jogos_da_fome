import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './Noise.js';

/**
 * A Cornucópia: o chifre de metal facetado no centro da ilha, os suprimentos espalhados
 * em volta e o círculo de plataformas dos 24 tributos.
 *
 * Escala real (1 unidade = 1 m, personagem de 1,8 m): o chifre tem ~21 m de comprimento,
 * boca de 12 m de largura × 7 m de altura (cabe uns 3 personagens empilhados na entrada)
 * e a cauda sobe ~14 m, como nas fotos de referência.
 * Frame local: a boca fica em +Z; `rot` gira o conjunto em Y.
 */
export const CORNUCOPIA = {
  rot: 0,
  length: 18,
  mouthHalfWidth: 6,
  mouthHeight: 7,
  tailRise: 14,
  platforms: 24,
  platformRing: 23, // raio (m) do círculo de tributos
  platformRadius: 1.05,
};

const N = 10; // seções ao longo do chifre

/** Seções (polígonos) do chifre, de t = 0 (boca) a t = 1 (cauda). */
function sections() {
  const C = CORNUCOPIA, rnd = mulberry32(11), out = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const taper = Math.pow(1 - t, 0.9);
    const w = C.mouthHalfWidth * taper + 0.45;
    const h = C.mouthHeight * Math.pow(1 - t, 0.8) + 0.9;
    const lift = C.tailRise * Math.pow(Math.max(0, (t - 0.5) / 0.5), 2.2);
    const cx = 5 * t * t * (1 + t); // a cauda entorta para o lado
    const z = C.length / 2 - C.length * t;
    const j = () => 1 + (rnd() - 0.5) * 0.16; // facetas irregulares (painéis dobrados)
    const pts = [
      [-w * j(), lift, 0], [w * j(), lift, 0],
      [w * 1.05 * j(), lift + h * 0.55, 0], [w * 0.42 * j(), lift + h * j(), 0],
      [-w * 0.42 * j(), lift + h * j(), 0], [-w * 1.05 * j(), lift + h * 0.55, 0],
    ].map(([x, y]) => new THREE.Vector3(x + cx, y, z));
    out.push({ t, pts, lift, w, cx, z });
  }
  return out;
}

function loftGeometry(secs) {
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const K = secs[0].pts.length;
  for (let i = 0; i < secs.length - 1; i++) {
    const A = secs[i].pts, B = secs[i + 1].pts;
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      // quadrilátero (A[k], A[k2], B[k2], B[k]) → dois triângulos, voltado para fora
      tri(A[k], A[k2], B[k2]);
      tri(A[k], B[k2], B[k]);
    }
  }
  // Tampa da cauda.
  const E = secs[secs.length - 1].pts;
  for (let k = 1; k < K - 1; k++) tri(E[0], E[k + 1], E[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Peça com cor por vértice. */
function box(w, h, d, color, x, y, z, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return paint(g, color);
}
function cylPart(r, h, color, x, y, z, rx = 0, ry = 0, rz = 0, seg = 8) {
  const g = new THREE.CylinderGeometry(r, r, h, seg).toNonIndexed();
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  return paint(g, color);
}
function paint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/**
 * Constrói tudo e devolve o grupo + os pontos de partida dos tributos.
 * @param {{ heightAt: Function }} terrain
 * @param {import('./CollisionWorld.js').CollisionWorld} collisions
 * @param {number} groundY altura do chão plano da ilha no centro
 */
export function buildCornucopia(terrain, collisions, groundY) {
  const C = CORNUCOPIA;
  const group = new THREE.Group();
  group.name = 'cornucopia';
  group.position.set(0, groundY, 0);
  group.rotation.y = C.rot;

  // --- Chifre ---
  const secs = sections();
  const geo = loftGeometry(secs);
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b97a4, metalness: 0.08, roughness: 0.5, flatShading: true, side: THREE.FrontSide });
  const inside = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 1, metalness: 0, flatShading: true, side: THREE.BackSide });
  const outer = new THREE.Mesh(geo, metal);
  const inner = new THREE.Mesh(geo, inside);
  outer.castShadow = true; outer.receiveShadow = true;
  inner.receiveShadow = true;
  group.add(outer, inner);

  // --- Suprimentos (caixas, barris, mochilas, armas) em volta da boca e dentro ---
  const rnd = mulberry32(77);
  const parts = [];
  const items = [];
  const spots = [];
  for (let i = 0; i < 34; i++) {
    const r = 1 + rnd() * 15, a = (rnd() * 1.4 + 0.15) * Math.PI; // meia-lua na frente da boca (+Z)
    spots.push([Math.cos(a) * r * 0.9, 1.5 + Math.sin(a) * r]);
  }
  spots.forEach(([x, z], i) => {
    const ry = rnd() * 6.283, kind = i % 6;
    if (kind === 0) { parts.push(box(1.1, 0.8, 0.8, 0x6b5a3c, x, 0.4, z, ry)); items.push([x, z, 0.8]); }
    else if (kind === 1) { parts.push(box(1.0, 1.0, 1.0, 0x4d5a3a, x, 0.5, z, ry)); parts.push(box(0.8, 0.7, 0.8, 0x6b5a3c, x + 0.1, 1.35, z, ry + 0.3)); items.push([x, z, 0.9]); }
    else if (kind === 2) { parts.push(cylPart(0.38, 0.9, 0x39434d, x, 0.45, z)); items.push([x, z, 0.4]); }
    else if (kind === 3) { parts.push(box(0.5, 0.65, 0.3, 0xc2672a, x, 0.33, z, ry)); parts.push(box(0.5, 0.65, 0.3, 0x2f6a8a, x + 0.7, 0.33, z + 0.2, ry + 1)); }
    else if (kind === 4) { // lanças e arcos no chão
      parts.push(cylPart(0.03, 2.2, 0x7a6a50, x, 0.08, z, Math.PI / 2, ry, 0, 5));
      parts.push(cylPart(0.025, 1.6, 0x8a7a5a, x + 0.3, 0.08, z + 0.2, Math.PI / 2, ry + 0.5, 0, 5));
    } else { parts.push(box(0.9, 0.3, 0.6, 0x3a3f46, x, 0.15, z, ry)); }
  });
  // Pilha grande de caixas na entrada.
  parts.push(box(1.6, 1.2, 1.2, 0x5a4b32, -2.2, 0.6, 8.5, 0.1), box(1.6, 1.2, 1.2, 0x5a4b32, -0.3, 0.6, 9.2, -0.2), box(1.4, 1.2, 1.2, 0x4d5a3a, -1.2, 1.8, 8.8, 0.3));
  const supplies = new THREE.Mesh(mergeGeometries(parts, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }));
  supplies.castShadow = true; supplies.receiveShadow = true;
  group.add(supplies);

  // --- Plataformas dos 24 tributos, em círculo equidistante da Cornucópia ---
  const platGeo = new THREE.CylinderGeometry(C.platformRadius, C.platformRadius * 1.08, 0.3, 24);
  const plats = new THREE.InstancedMesh(platGeo, new THREE.MeshStandardMaterial({ color: 0x3a4149, metalness: 0.1, roughness: 0.5 }), C.platforms);
  const ringGeo = new THREE.TorusGeometry(C.platformRadius * 0.82, 0.05, 6, 28).rotateX(Math.PI / 2);
  const rings = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffb347 }), C.platforms);
  const starts = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < C.platforms; i++) {
    const a = (i / C.platforms) * Math.PI * 2;
    const x = Math.sin(a) * C.platformRing, z = Math.cos(a) * C.platformRing;
    // O grupo está girado/elevado: as plataformas ficam no mundo, então calcula direto no mundo.
    const wx = x, wz = z, y = terrain.heightAt(wx, wz);
    // (posições relativas ao grupo, que está em (0, groundY, 0) com rotação C.rot)
    const c = Math.cos(-C.rot), s = Math.sin(-C.rot);
    m.makeTranslation(wx * c + wz * s, y + 0.12 - groundY, -wx * s + wz * c);
    plats.setMatrixAt(i, m);
    m.elements[13] += 0.17;
    rings.setMatrixAt(i, m);
    starts.push({ x: wx, y: y + 0.27, z: wz, yaw: Math.atan2(-wx, -wz) }); // olhando para o chifre
  }
  plats.castShadow = true; plats.receiveShadow = true;
  group.add(plats, rings);

  // --- Colisão: paredes do chifre (lados + cauda) e suprimentos ---
  const toWorld = (lx, lz) => {
    const c = Math.cos(C.rot), s = Math.sin(C.rot);
    return [lx * c + lz * s, -lx * s + lz * c];
  };
  for (let i = 0; i < secs.length - 1; i++) {
    const A = secs[i], B = secs[i + 1];
    if (B.lift > 1.6) break; // a cauda suspensa não bloqueia embaixo
    for (const side of [0, 1]) {
      const pa = A.pts[side === 0 ? 0 : 1], pb = B.pts[side === 0 ? 0 : 1];
      const [ax, az] = toWorld(pa.x, pa.z), [bx, bz] = toWorld(pb.x, pb.z);
      collisions.addWall(ax, az, bx, bz, 0.8, 'cornucopia');
    }
  }
  const last = secs.find((s) => s.lift > 1.6) ?? secs.at(-1);
  { const [x, z] = toWorld(last.cx, last.z); collisions.addCircle(x, z, last.w + 0.6, 'cornucopia'); }
  for (const [x, z, r] of items) { const [wx, wz] = toWorld(x, z); collisions.addCircle(wx, wz, r, 'supply'); }

  return { group, starts };
}
