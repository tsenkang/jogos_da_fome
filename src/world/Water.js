import * as THREE from 'three';
import { WORLD } from '../config/worldConfig.js';

/** Mar, lago e rios: um plano no nível da água com ondas suaves e reflexo do céu. */
export class Water {
  constructor() {
    const size = 6000;
    const geo = new THREE.PlaneGeometry(size, size, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.uniforms = { uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x0d3a52) }, uShallow: { value: new THREE.Color(0x3d9aa0) } };
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1d6e86, transparent: true, opacity: 0.8, roughness: 0.12, metalness: 0.05,
      normalMap: makeWaterNormal(), normalScale: new THREE.Vector2(0.55, 0.55),
    });
    mat.normalMap.repeat.set(size / 14, size / 14);
    this.mat = mat;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = WORLD.waterLevel - 0.12;
    this.mesh.renderOrder = 2;
    this.mesh.receiveShadow = false;
  }

  update(t, center) {
    this.mat.normalMap.offset.set(t * 0.012, t * 0.007);
    // Acompanha o jogador em saltos da grade para a textura não "deslizar".
    this.mesh.position.x = Math.round(center.x / 14) * 14;
    this.mesh.position.z = Math.round(center.z / 14) * 14;
  }
}

function makeWaterNormal() {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  const h = new Float32Array(N * N);
  const TAU = Math.PI * 2;
  const waves = [[3, 1, 0.5], [2, 5, 0.4], [7, 3, 0.25], [5, 9, 0.2], [11, 6, 0.12], [1, 8, 0.3]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const [fx, fy, a] of waves) v += a * Math.sin(TAU * (fx * x + fy * y) / N + fx * 1.7 + fy * 0.9);
    h[y * N + x] = v;
  }
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1);
    const nx = -dx * 2.2, ny = -dy * 2.2, nz = 1, l = Math.hypot(nx, ny, nz);
    const i = (y * N + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
