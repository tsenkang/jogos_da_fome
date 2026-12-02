import * as THREE from 'three';

/**
 * Sensação de impacto: faíscas/poeira no ponto do golpe, "hit-stop" (o tempo quase para por um
 * instante), tremida de câmera, pancada sonora e vinheta vermelha quando é o jogador que apanha.
 */
export class CombatFx {
  constructor(scene, audio, hud, getPlayer) {
    this.audio = audio; this.hud = hud; this.getPlayer = getPlayer;
    this.shake = 0;
    this.slowT = 0;
    this.deathSlow = 0;
    const n = 60;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -9999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), grad = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, '#fff'); grad.addColorStop(0.5, 'rgba(255,230,190,.7)'); grad.addColorStop(1, 'rgba(255,230,190,0)');
    x.fillStyle = grad; x.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, alphaTest: 0.01, fog: false }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.n = n;
  }

  /** Chamado por Player.receiveHit. */
  hit({ point, strength = 1, victim, attacker, blocked = false, head = false }) {
    if (blocked) this.audio?.block?.(strength); else this.audio?.hit?.(strength * (head ? 1.15 : 1));
    this.slowT = Math.max(this.slowT, blocked ? 0.045 : 0.06 + 0.035 * strength); // hit-stop
    const player = this.getPlayer();
    if (victim === player || attacker === player) this.shake = Math.max(this.shake, (blocked ? 0.05 : 0.11) * strength);
    if (victim === player && !blocked) this.hud?.damage?.(strength);
    const p = point ?? victim.pos.clone().setY(victim.pos.y + 1.3);
    const k = blocked ? 10 : 18;
    for (let i = 0, made = 0; i < this.n && made < k; i++) {
      if (this.life[i] > 0) continue;
      made++;
      this.life[i] = 0.25 + Math.random() * 0.3;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const s = (blocked ? 1.5 : 2.8) * (0.5 + Math.random());
      this.vel[i * 3] = (Math.random() - 0.5) * s * 2; this.vel[i * 3 + 1] = Math.random() * s; this.vel[i * 3 + 2] = (Math.random() - 0.5) * s * 2;
    }
  }

  /** Morte: câmera lenta curta quando o jogador morre ou mata. */
  /** Esquivou de um golpe: zunido curto e aviso na tela se foi o jogador. */
  dodge(who) {
    this.audio?.whoosh?.(0.9);
    if (who === this.getPlayer()) this.hud?.message?.('ESQUIVOU');
  }

  death(who) {
    const player = this.getPlayer();
    this.deathSlow = who === player ? 1.1 : 0.45;
    this.shake = Math.max(this.shake, 0.14);
  }

  /** Fator de tempo do jogo (hit-stop e câmera lenta) — usar nos personagens. */
  timeScale() { return this.slowT > 0 ? 0.08 : this.deathSlow > 0 ? 0.3 : 1; }

  update(dt) {
    if (this.slowT > 0) this.slowT -= dt;
    if (this.deathSlow > 0) this.deathSlow -= dt;
    this.shake = Math.max(0, this.shake - dt * 0.6);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -9999; continue; }
      this.vel[i * 3 + 1] -= 9 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
