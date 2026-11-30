import * as THREE from 'three';
import { ARENA } from '../config/arena.js';
import { AudioFx } from './AudioFx.js';

/**
 * Barreira invisível em forma de cilindro (raio ARENA.radius, centrada em 0,0).
 * Ao encostar: choque (relâmpagos + flash + som) e arremesso para dentro da arena.
 * O campo em si não tem malha nenhuma — só os efeitos do choque aparecem.
 */
export class Barrier {
  constructor(scene, audio, hud) {
    this.audio = audio;
    this.hud = hud;
    this.bolts = [];
    this.light = new THREE.PointLight(0x9fd0ff, 0, 60, 1.6);
    scene.add(this.light);
    this.flashT = 0;
    this.mat = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.group = new THREE.Group();
    scene.add(this.group);
    // Faíscas.
    const n = 120;
    this.sparkPos = new Float32Array(n * 3);
    this.sparkVel = new Float32Array(n * 3);
    this.sparkLife = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    const dot = document.createElement('canvas'); dot.width = dot.height = 32;
    const dg = dot.getContext('2d'), grad = dg.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, 'rgba(190,225,255,.8)'); grad.addColorStop(1, 'rgba(190,225,255,0)');
    dg.fillStyle = grad; dg.fillRect(0, 0, 32, 32);
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbfe0ff, size: 0.45, map: new THREE.CanvasTexture(dot), alphaTest: 0.01, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.sparks.frustumCulled = false;
    this.sparkLife.fill(0);
    for (let i = 0; i < n; i++) this.sparkPos[i * 3 + 1] = -9999;
    scene.add(this.sparks);
  }

  /** Distância (m) de um ponto até o campo de força. Negativo = já fora. */
  distanceTo(x, z) {
    return ARENA.radius - Math.hypot(x, z);
  }

  /** Direção (unitária, XZ) que aponta para dentro da arena a partir de (x, z). */
  inward(x, z, out) {
    const d = Math.hypot(x, z) || 1;
    return out.set(-x / d, 0, -z / d);
  }

  /** Dispara os efeitos do choque no ponto de contato (cx, cy, cz). */
  shock(cx, cy, cz, silent = false) {
    this.audio.zap();
    if (!silent) { this.hud.flash(1); this.hud.message('⚡ CAMPO DE FORÇA'); }
    this.light.position.set(cx, cy + 1.5, cz);
    this.light.intensity = 900;
    this.flashT = 0.45;
    // Relâmpagos subindo pelo campo, em volta do ponto de contato.
    const outward = new THREE.Vector3(cx, 0, cz).normalize();
    const tangent = new THREE.Vector3(-outward.z, 0, outward.x);
    for (let k = 0; k < 7; k++) {
      const pts = [];
      const off = (Math.random() - 0.5) * 8;
      let x = cx + tangent.x * off, y = cy - 1 + Math.random(), z = cz + tangent.z * off;
      const topY = cy + 3 + Math.random() * 6, steps = 14;
      for (let i = 0; i <= steps; i++) pts.push(new THREE.Vector3(x, y, z));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(geo, this.mat);
      line.frustumCulled = false;
      this.group.add(line);
      this.bolts.push({ line, life: 0.28 + Math.random() * 0.2, max: 0.5, x0: x, y0: y, z0: z, topY, tangent, steps });
    }
    // Faíscas.
    for (let i = 0; i < this.sparkLife.length; i++) {
      this.sparkLife[i] = 0.4 + Math.random() * 0.7;
      this.sparkPos[i * 3] = cx + (Math.random() - 0.5) * 1.2; this.sparkPos[i * 3 + 1] = cy + Math.random() * 2; this.sparkPos[i * 3 + 2] = cz + (Math.random() - 0.5) * 1.2;
      const s = 3 + Math.random() * 7;
      this.sparkVel[i * 3] = -outward.x * s + (Math.random() - 0.5) * 6; this.sparkVel[i * 3 + 1] = 2 + Math.random() * 6; this.sparkVel[i * 3 + 2] = -outward.z * s + (Math.random() - 0.5) * 6;
    }
  }

  update(dt, playerPos) {
    // Zumbido elétrico: mais forte quanto mais perto do campo.
    this.audio.setHum(THREE.MathUtils.clamp(1 - this.distanceTo(playerPos.x, playerPos.z) / ARENA.humDistance, 0, 1));
    // Relâmpagos (zigue-zague novo a cada quadro).
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) { this.group.remove(b.line); b.line.geometry.dispose(); this.bolts.splice(i, 1); continue; }
      const p = b.line.geometry.attributes.position;
      for (let s = 0; s <= b.steps; s++) {
        const t = s / b.steps, j = (Math.random() - 0.5) * 1.6 * Math.sin(t * Math.PI);
        p.setXYZ(s, b.x0 + b.tangent.x * j, b.y0 + (b.topY - b.y0) * t, b.z0 + b.tangent.z * j);
      }
      p.needsUpdate = true;
    }
    this.mat.opacity = 0.6 + Math.random() * 0.4;
    // Faíscas caindo.
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      if (this.sparkLife[i] <= 0) { this.sparkPos[i * 3 + 1] = -9999; continue; }
      this.sparkVel[i * 3 + 1] -= 14 * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.light.intensity = Math.max(0, this.flashT / 0.45) * 900 * (0.6 + Math.random() * 0.4);
    } else this.light.intensity = 0;
  }
}
