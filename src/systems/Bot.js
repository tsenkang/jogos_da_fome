import * as THREE from 'three';
import { Player } from './Player.js';

/**
 * Bot de teste: um segundo Y Bot (vermelho) que anda pela área, persegue o jogador de perto
 * e bate nele. Em modo "boneco" (tecla B) fica parado só apanhando.
 */
export class Bot {
  constructor(opts) {
    const bot = this;
    // HUD de mentira: a vida do bot aparece numa barra sobre a cabeça.
    const hud = { setHealth: (f) => bot.drawBar(f), message() {}, flash() {}, count() {} };
    this.p = new Player({ ...opts, hud });
    this.p.isBot = true;
    this.hostile = true;
    this.cool = 1.5;
    this.wanderT = 0;
    this.goal = new THREE.Vector3();
    this.input = { dir: null, sprint: false, jump: false };
  }

  async load(url) {
    await this.p.load(url, { tint: 0xd8503c });
    // Barra de vida (sprite) acima da cabeça.
    const c = (this.canvas = document.createElement('canvas'));
    c.width = 128; c.height = 20;
    this.tex = new THREE.CanvasTexture(c);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, depthTest: false, transparent: true, fog: false }));
    this.sprite.scale.set(1.3, 0.2, 1);
    this.sprite.position.y = 2.25;
    this.sprite.renderOrder = 10;
    this.p.root.add(this.sprite);
    this.drawBar(1);
  }

  drawBar(f) {
    if (!this.canvas) return;
    const g = this.canvas.getContext('2d');
    g.clearRect(0, 0, 128, 20);
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, 128, 20);
    g.fillStyle = f > 0.35 ? '#e8b84a' : '#d33a2c'; g.fillRect(3, 3, 122 * Math.max(0, f), 14);
    this.tex.needsUpdate = true;
  }

  spawn(x, z, yaw) {
    this.p.spawnPoint = { x, z, yaw };
    this.home = new THREE.Vector3(x, 0, z);
    this.p.spawn(x, z, yaw);
  }

  update(dt, target) {
    const p = this.p, inp = this.input;
    inp.dir = null; inp.sprint = false;
    this.cool -= dt;
    if (p.alive && !p.frozen && p.stun <= 0 && !p.busy) {
      const dx = target.pos.x - p.pos.x, dz = target.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (this.hostile && target.alive && d < 35) {
        if (d > 1.35) { inp.dir = { x: dx, z: dz }; inp.sprint = d > 9; }
        else if (this.cool <= 0) {
          p.tryAttack(Math.random() < 0.65 ? 'punch' : 'elbow', Math.atan2(dx, dz));
          this.cool = 1.3 + Math.random() * 1.2;
        } else p.yaw = Math.atan2(dx, dz);
      } else if (this.hostile) {
        // Passeia por perto do ponto de partida.
        this.wanderT -= dt;
        if (this.wanderT <= 0) {
          this.wanderT = 3 + Math.random() * 4;
          const a = Math.random() * 6.283, r = Math.random() * 18;
          this.goal.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
        }
        const gx = this.goal.x - p.pos.x, gz = this.goal.z - p.pos.z;
        if (Math.hypot(gx, gz) > 1.5) inp.dir = { x: gx, z: gz };
      }
    }
    p.update(dt, inp, 0);
  }
}
