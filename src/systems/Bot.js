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
    this.p.dmgMul = 0.6;
    this.hostile = true;
    this.cool = 1.5;
    this.state = 'approach'; this.stateT = 0; this.combo = 0; this.strafe = 1; this.guardT = 0; this.react = 0; this.sawThreat = false; this.willGuard = false;
    this.wanderT = 0;
    this.goal = new THREE.Vector3();
    this.input = { dir: null, sprint: false, jump: false, guard: false };
    this.stuckT = 0; this.detourT = 0; this.detourSign = 1;
    this.world = null; // { pickups, grab } — para o bot buscar armas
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

  /**
   * IA de luta: aproxima, fica à distância de combate rondando de lado, ataca em sequência (1 a 3
   * golpes), recua e volta. Levanta a guarda quando vê o jogador atacando. Tem tempo de reação.
   */
  update(dt, target) {
    const p = this.p, inp = this.input;
    inp.dir = null; inp.sprint = false; inp.guard = false; inp.dodge = false;
    this.cool -= dt; this.stateT -= dt; this.guardT -= dt; this.react -= dt;
    if (p.alive && !p.frozen && p.stun <= 0 && !p.busy) {
      const dx = target.pos.x - p.pos.x, dz = target.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      const to = d > 1e-3 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 }, side = { x: -to.z * this.strafe, z: to.x * this.strafe };
      // Sem arma e com uma por perto: vai pegar (a não ser que o jogador esteja colado nele).
      const wp = !p.weapon && this.world ? this.world.pickups.nearest(p.pos.x, p.pos.z, 45) : null;
      if (wp && this.hostile && (d > 4.5 || !target.alive)) {
        const gx = wp.x - p.pos.x, gz = wp.z - p.pos.z, gd = Math.hypot(gx, gz);
        if (gd < 1.8) this.world.grab(p); else { inp.dir = { x: gx, z: gz }; inp.sprint = gd > 8 && p.stamina > 30; }
      } else if (this.hostile && target.alive && d < 35) {
        // Viu o jogador atacando de perto: depois de um instante de reação, às vezes se protege.
        const threat = target.attack && d < 2.6;
        if (threat && !this.sawThreat) { this.sawThreat = true; this.react = 0.18 + Math.random() * 0.2; this.willGuard = Math.random() < 0.55; }
        if (!threat) this.sawThreat = false;
        if (threat && this.willGuard && this.react <= 0) {
          // às vezes esquiva em vez de bloquear (para trás ou abaixando)
          if (Math.random() < 0.35 && p.stamina > 25) { inp.dodge = true; this.willGuard = false; if (Math.random() < 0.5) inp.dir = { x: -to.x, z: -to.z }; }
          else this.guardT = 0.5;
        }
        if (this.guardT > 0) { inp.guard = true; p.turnTo = Math.atan2(dx, dz); }
        else if (this.state === 'approach') {
          // com o tridente e o jogador a média distância: às vezes arremessa a lança
          if (p.weapon?.type === 'trident' && d > 6 && d < 16 && Math.random() < 0.6 * dt && p.tryThrow()) return p.update(dt, inp, 0);
          if (d > 1.5) { inp.dir = { x: to.x, z: to.z }; inp.sprint = d > 9; }
          else { this.state = 'fight'; this.combo = 1 + Math.floor(Math.random() * 2); this.cool = 0.25 + Math.random() * 0.45; this.strafe = Math.random() < 0.5 ? 1 : -1; }
        } else if (this.state === 'fight') {
          if (d > 2.3) this.state = 'approach';
          else {
            p.turnTo = Math.atan2(dx, dz);
            // Jogador quase morto e ao alcance: finaliza (arremesso de ombro).
            if (target.health <= 40 && d < 1.7 && Math.random() < 2.5 * dt && p.tryFinisher()) return p.update(dt, inp, 0);
            // ronda de lado enquanto espera o momento de bater (e mantém a distância)
            inp.dir = { x: side.x * 0.7 + (d < 0.95 ? -to.x : d > 1.5 ? to.x * 0.5 : 0), z: side.z * 0.7 + (d < 0.95 ? -to.z : d > 1.5 ? to.z * 0.5 : 0) };
            if (this.cool <= 0 && d < 1.8) {
              const r = Math.random(), guarding = target.guardW > 0.6;
              // contra guarda: chute (empurra); senão mistura soco, uppercut e cotovelada
              const kind = p.weapon && r < 0.8 ? p.weapon.type : guarding && r < 0.6 ? 'kick' : d < 1.1 && r < 0.22 ? 'knee' : r < 0.5 ? 'punchV' : r < 0.66 ? 'uppercut' : r < 0.84 ? 'elbowV' : 'kick';
              if (p.tryAttack(kind, Math.atan2(dx, dz))) {
                this.combo--; this.cool = 0.15 + Math.random() * 0.25;
                if (this.combo <= 0) { this.state = 'retreat'; this.stateT = 1.6 + Math.random() * 1.8; }
              }
            }
          }
        } else if (this.state === 'retreat') {
          inp.dir = { x: -to.x * 0.8 + side.x * 0.5, z: -to.z * 0.8 + side.z * 0.5 };
          p.turnTo = Math.atan2(dx, dz);
          if (this.stateT <= 0 || d > 4.5) this.state = 'approach';
        }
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
        this.state = 'approach';
      }
    }
    // Preso numa parede/obstáculo (quer andar mas não sai do lugar): desvia de lado por um instante.
    const moved = this.lastX === undefined ? 9 : Math.hypot(p.pos.x - this.lastX, p.pos.z - this.lastZ) / Math.max(dt, 1e-3);
    this.lastX = p.pos.x; this.lastZ = p.pos.z;
    if (inp.dir && moved < 0.5 && !p.busy && p.stun <= 0) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    if (this.stuckT > 0.5 && this.detourT <= 0) { this.detourT = 1.1; this.detourSign = Math.random() < 0.5 ? 1 : -1; this.stuckT = 0; }
    if (this.detourT > 0) {
      this.detourT -= dt;
      if (inp.dir) { const a = 1.3 * this.detourSign, c = Math.cos(a), sn = Math.sin(a); inp.dir = { x: inp.dir.x * c - inp.dir.z * sn, z: inp.dir.x * sn + inp.dir.z * c }; }
    }
    p.update(dt, inp, 0);
  }
}
