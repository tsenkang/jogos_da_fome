import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { fetchBinary } from '../world/binary.js';
import { PLAYER, WORLD } from '../config/worldConfig.js';
import { ARENA } from '../config/arena.js';

const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpQ3 = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
const clamp = THREE.MathUtils.clamp;
// Velocidade (m/s) em que cada clipe do Mixamo foi gravado: serve para não deslizar os pés.
const WALK_NATURAL = 1.5, RUN_NATURAL = 4.6;

/**
 * Jogador: modelo Y Bot (FBX do Mixamo, sem animações embutidas → andar, correr, pular,
 * nadar e o choque são animados por código, girando os ossos), movimento, colisão e vida.
 */
export class Player {
  constructor({ terrain, collisions, barrier, hud, audio }) {
    this.terrain = terrain;
    this.collisions = collisions;
    this.barrier = barrier;
    this.hud = hud;
    this.audio = audio;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; // direção para onde o corpo olha
    this.onGround = true;
    this.swimming = false;
    this.stun = 0;
    this.stunAge = 0;
    this.frozen = false; // contagem regressiva: parado na plataforma
    this.health = 100;
    this.deadT = 0;
    this.phase = 0;
    this.speedNow = 0;
    this.root = new THREE.Group(); // posição no mundo
    this.pivot = new THREE.Group(); // inclinação (cair / nadar) e giro
    this.root.add(this.pivot);
    this.bones = {};
    this.rest = {};
    this.lie = 0; // 0 em pé … 1 caído de costas
    this.swimLean = 0;
    this._in = new THREE.Vector3();
  }

  async load(url) {
    const fbx = new FBXLoader().parse(await fetchBinary(url), url.slice(0, url.lastIndexOf('/') + 1));
    // Escala para 1,8 m de altura (o FBX do Mixamo vem em centímetros).
    const box = new THREE.Box3().setFromObject(fbx);
    const s = PLAYER.height / (box.max.y - box.min.y);
    fbx.scale.multiplyScalar(s);
    fbx.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(fbx);
    fbx.position.y -= b2.min.y;
    fbx.traverse((o) => {
      if (o.isBone) {
        // O FBX traz um osso "fantasma" com o mesmo nome dentro de cada osso: vale o primeiro (o verdadeiro).
        const key = o.name.replace('mixamorig:', '').replace('mixamorig', '');
        if (!(key in this.bones)) this.bones[key] = o;
      }
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map) m.map.colorSpace = THREE.SRGBColorSpace; m.shininess = 20; }
      }
    });
    for (const [n, b] of Object.entries(this.bones)) this.rest[n] = b.quaternion.clone();
    this.hipsRestPos = this.bones.Hips?.position.clone();
    this.pivot.add(fbx);
    this.model = fbx;
    await this.loadClips(url.slice(0, url.lastIndexOf('/') + 1) + 'anims.json');
    this.hasBones = !!(this.bones.Hips && this.bones.LeftUpLeg && this.bones.LeftArm);
  }

  /** Andar e correr: animações do Mixamo (Standard Walk / Running), extraídas para anims.json. */
  async loadClips(url) {
    try {
      const data = await (await fetch(url)).json();
      this.mixer = new THREE.AnimationMixer(this.model);
      this.actions = {};
      for (const k of ['walk', 'run']) {
        const a = this.mixer.clipAction(THREE.AnimationClip.parse(data[k]));
        a.play(); a.setEffectiveWeight(0);
        this.actions[k] = a;
      }
    } catch (e) { console.warn('Animações de andar/correr indisponíveis, usando a procedural', e); this.mixer = null; }
  }

  spawn(x, z, yaw = this.yaw) {
    this.pos.set(x, this.terrain.heightAt(x, z) + 0.27, z);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.stun = 0; this.lie = 0; this.health = 100; this.deadT = 0;
    this.hud.setHealth(1);
  }

  /** Gira um osso por uma rotação feita em eixos do MUNDO (alinhados ao personagem). */
  rotBone(name, qWorldDelta) {
    const b = this.bones[name];
    if (!b) return;
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(tmpQ);
    // novo local = inv(pai) · delta · pai · repouso
    tmpQ2.copy(tmpQ).invert().multiply(qWorldDelta).multiply(tmpQ).multiply(this.rest[name]);
    b.quaternion.copy(tmpQ2);
  }

  /** delta = Rz(roll) depois Rx(pitch) (em eixos do personagem, já levados ao mundo). */
  pose(name, pitch = 0, roll = 0, yaw = 0) {
    this.pivot.getWorldQuaternion(tmpQ3);
    const q = new THREE.Quaternion().setFromAxisAngle(AX, pitch)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))
      .multiply(new THREE.Quaternion().setFromAxisAngle(AZ, roll));
    // leva do referencial do personagem para o mundo: Qp · q · Qp⁻¹
    const w = tmpQ3.clone().multiply(q).multiply(tmpQ3.clone().invert());
    this.rotBone(name, w);
  }

  update(dt, input, camYaw) {
    if (this.deadT > 0) { this.deadT -= dt; if (this.deadT <= 0) this.respawn(); }
    const t = this.terrain;
    const stunned = this.stun > 0;
    if (stunned) { this.stun -= dt; this.stunAge += dt; }

    // --- Intenção de movimento (relativa à câmera) ---
    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iz = (input.back ? 1 : 0) - (input.fwd ? 1 : 0);
    let wantX = 0, wantZ = 0, moving = false;
    if (!stunned && !this.frozen && this.deadT <= 0 && (ix || iz)) {
      const l = Math.hypot(ix, iz);
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      // câmera olha para -Z quando camYaw = 0
      wantX = (ix * cos + iz * sin) / l;
      wantZ = (-ix * sin + iz * cos) / l;
      moving = true;
    }
    const ground = t.heightAt(this.pos.x, this.pos.z);
    const depth = WORLD.waterLevel - ground;
    this.swimming = depth > 0.9 && this.pos.y <= WORLD.waterLevel + 0.1;

    let speed = PLAYER.walkSpeed * (input.sprint ? PLAYER.sprintMultiplier : 1);
    if (this.swimming) speed = PLAYER.swimSpeed * (input.sprint ? 1.4 : 1);
    else if (depth > 0.3) speed *= 0.7; // vau
    const accel = this.onGround || this.swimming ? 32 : 6;
    if (!stunned) {
      const k = 1 - Math.exp(-accel * dt);
      this.vel.x += (wantX * speed - this.vel.x) * k;
      this.vel.z += (wantZ * speed - this.vel.z) * k;
    } else if (this.onGround) {
      const f = Math.exp(-ARENA.groundDrag * dt);
      this.vel.x *= f; this.vel.z *= f;
    }

    // --- Pulo / gravidade ---
    if (this.swimming) {
      this.pos.y += (WORLD.waterLevel - 0.35 - this.pos.y) * (1 - Math.exp(-8 * dt));
      this.vel.y = 0;
      this.onGround = false;
    } else {
      if (input.jump && this.onGround && !stunned && !this.frozen && this.deadT <= 0) { this.vel.y = PLAYER.jumpSpeed; this.onGround = false; }
      this.vel.y += PLAYER.gravity * dt;
      this.pos.y += this.vel.y * dt;
    }

    // --- Deslocamento horizontal com colisão e paredões ---
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const stepOk = (x, z) => !(this.onGround && t.heightAt(x, z) - this.pos.y > 0.75 && !stunned);
    let mx = this.pos.x, mz = this.pos.z;
    if (stepOk(nx, mz)) mx = nx; else this.vel.x = 0;
    if (stepOk(mx, nz)) mz = nz; else this.vel.z = 0;
    this.pos.x = mx; this.pos.z = mz;
    this.collisions.resolve(this.pos, PLAYER.radius);

    // --- Chão ---
    const g2 = t.heightAt(this.pos.x, this.pos.z);
    if (!this.swimming) {
      if (this.pos.y <= g2) {
        this.pos.y = g2; this.vel.y = 0; this.onGround = true;
      } else if (this.onGround && this.pos.y - g2 < 0.5 && this.vel.y <= 0) {
        this.pos.y = g2; // desce ladeira colado ao chão
      } else this.onGround = false;
    }

    // --- Campo de força ---
    const dist = this.barrier.distanceTo(this.pos.x, this.pos.z);
    if (dist < PLAYER.radius) {
      const inward = this.barrier.inward(this.pos.x, this.pos.z, this._in);
      // Nunca atravessa: se já passou do limite, volta para a borda.
      const lim = ARENA.radius - PLAYER.radius;
      const d = Math.hypot(this.pos.x, this.pos.z);
      if (d > lim) { this.pos.x *= lim / d; this.pos.z *= lim / d; }
      if (this.stun <= 0 && this.deadT <= 0) this.shockPlayer(inward);
      else { // já arremessado e ainda empurrando para fora: só zera a parte que vai para fora
        const out = -(this.vel.x * inward.x + this.vel.z * inward.z);
        if (out > 0) { this.vel.x += inward.x * out; this.vel.z += inward.z * out; }
      }
    }

    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    if (moving) this.yaw = lerpAngle(this.yaw, Math.atan2(wantX, wantZ), 1 - Math.exp(-14 * dt));
    this.animate(dt, moving, stunned);

    this.root.position.copy(this.pos);
  }

  shockPlayer(inward) {
    this.barrier.shock(this.pos.x, this.pos.y, this.pos.z);
    this.vel.set(inward.x * ARENA.knockbackSpeed, ARENA.knockbackLift, inward.z * ARENA.knockbackSpeed);
    this.onGround = false;
    this.pos.y += 0.05;
    this.stun = ARENA.stunTime;
    this.stunAge = 0;
    this.swimming = false;
    this.facingOut = Math.atan2(-inward.x, -inward.z); // olhando para o campo
    this.yaw = this.facingOut;
    this.hurt(ARENA.shockDamage);
    this.lieDir = 1;
  }

  hurt(n) {
    if (n <= 0) return;
    this.health = Math.max(0, this.health - n);
    this.hud.setHealth(this.health / 100);
    if (this.health <= 0 && this.deadT <= 0) {
      this.deadT = 3.5;
      this.stun = Math.max(this.stun, 3.5);
      this.hud.message('VOCÊ CAIU');
    }
  }

  respawn() {
    this.spawn(this.spawnPoint.x, this.spawnPoint.z, this.spawnPoint.yaw);
    this.hud.message('NOVA RODADA');
  }

  animate(dt, moving, stunned) {
    this.pivot.rotation.y = this.yaw;
    if (!this.hasBones) return;
    const B = this.bones;
    // Quanto o corpo está caído de costas (arremessado) e inclinado (nadando).
    const targetLie = stunned ? 1 : 0;
    this.lie += (targetLie - this.lie) * (1 - Math.exp(-(stunned ? 14 : 7) * dt));
    this.swimLean += ((this.swimming ? 1 : 0) - this.swimLean) * (1 - Math.exp(-8 * dt));
    this.pivot.rotation.x = -this.lie * 1.35 + this.swimLean * 1.15;
    this.model.position.y = this.lie * 0.0;
    this.pivot.position.y = this.lie * 0.45 + this.swimLean * 0.2;

    const spd = this.speedNow;
    // Andar/correr no chão: toca os clipes do Mixamo (peso e velocidade seguem a velocidade real).
    const clips = this.mixer && this.lie < 0.05 && this.onGround && !this.swimming && spd > 0.3;
    if (this.mixer) {
      const { walk, run } = this.actions;
      if (clips) {
        const r = clamp((spd - PLAYER.walkSpeed * 1.1) / (PLAYER.walkSpeed * PLAYER.sprintMultiplier * 0.85 - PLAYER.walkSpeed * 1.1), 0, 1);
        walk.setEffectiveWeight(1 - r); run.setEffectiveWeight(r);
        walk.timeScale = clamp(spd / WALK_NATURAL, 0.5, 2.2);
        run.timeScale = clamp(spd / RUN_NATURAL, 0.6, 1.8);
      } else { walk.setEffectiveWeight(0); run.setEffectiveWeight(0); }
      if (clips) { this.mixer.update(dt); return; }
    }

    // Reset aos ossos de repouso (pose procedural: parado, no ar, nadando, caído).
    for (const n in this.rest) B[n].quaternion.copy(this.rest[n]);
    if (B.Hips && this.hipsRestPos) B.Hips.position.copy(this.hipsRestPos);
    this.pivot.updateMatrixWorld(true);

    const gait = clamp(spd / (PLAYER.walkSpeed * PLAYER.sprintMultiplier), 0, 1);
    this.phase += dt * (this.swimming ? 4 : (3.2 + spd * 1.15)) * (spd > 0.3 ? 1 : 0);
    const ph = this.phase;
    const amp = this.swimming ? 0.5 : 0.35 + gait * 0.55;
    const air = !this.onGround && !this.swimming;
    const k = (n) => n; // legibilidade

    if (this.lie > 0.05) {
      // Choque: convulsão (braços e pernas tremendo) enquanto caído.
      const tt = performance.now() / 1000, shake = this.stunAge < 0.9 ? 1 : 0.25;
      const j = (a, f) => Math.sin(tt * f + a) * Math.sin(tt * f * 0.37 + a * 2);
      this.pose('Spine', j(0, 71) * 0.25 * shake + 0.25, j(1, 53) * 0.2 * shake);
      this.pose('Head', j(2, 83) * 0.3 * shake, j(3, 61) * 0.25 * shake);
      this.pose('LeftArm', -1.5 + j(4, 67) * 0.6 * shake, -0.9 + j(5, 59) * 0.5 * shake);
      this.pose('RightArm', -1.5 + j(6, 73) * 0.6 * shake, 0.9 + j(7, 61) * 0.5 * shake);
      this.pose('LeftForeArm', -0.5 + j(8, 89) * 0.5 * shake);
      this.pose('RightForeArm', -0.5 + j(9, 97) * 0.5 * shake);
      this.pose('LeftUpLeg', -0.5 + j(10, 77) * 0.6 * shake, -0.2);
      this.pose('RightUpLeg', -0.3 + j(11, 69) * 0.6 * shake, 0.2);
      this.pose('LeftLeg', 0.5 + j(12, 91) * 0.5 * shake);
      this.pose('RightLeg', 0.7 + j(13, 79) * 0.5 * shake);
      return;
    }

    // Braços descem da pose em T (≈ 72°) e balançam contra as pernas.
    const drop = 1.25;
    const sw = Math.sin(ph);
    const swim = this.swimming;
    const hipsBob = swim ? 0 : Math.abs(Math.cos(ph)) * 0.03 * gait * 4;
    if (B.Hips && this.hipsRestPos) B.Hips.position.y = this.hipsRestPos.y + hipsBob * 100 * (this.model.scale.y); // posição está em unidades do osso
    const lean = swim ? 0 : gait * 0.28;
    this.pose('Spine', -lean * 0.6 + (spd < 0.3 ? Math.sin(performance.now() / 700) * 0.01 : 0), Math.sin(ph) * 0.05 * gait);
    this.pose('Spine1', -lean * 0.4);

    if (air) {
      this.pose('LeftUpLeg', -0.7); this.pose('RightUpLeg', 0.2);
      this.pose('LeftLeg', 1.0); this.pose('RightLeg', 0.5);
      this.pose('LeftArm', 0.6, -0.9); this.pose('RightArm', 0.6, 0.9);
    } else if (swim) {
      const s2 = Math.sin(ph * 1.4), c2 = Math.cos(ph * 1.4);
      this.pose('LeftUpLeg', -s2 * 0.35); this.pose('RightUpLeg', s2 * 0.35);
      this.pose('LeftArm', -Math.PI / 2 - c2 * 1.1 + 0.2, -0.2); this.pose('RightArm', -Math.PI / 2 + c2 * 1.1 + 0.2, 0.2);
      this.pose('LeftForeArm', -0.3); this.pose('RightForeArm', -0.3);
    } else {
      this.pose('LeftUpLeg', -sw * amp);
      this.pose('RightUpLeg', sw * amp);
      // joelho dobra quando a perna volta para a frente
      this.pose('LeftLeg', Math.max(0, Math.sin(ph + 1.6)) * (0.4 + gait * 1.2));
      this.pose('RightLeg', Math.max(0, Math.sin(ph + 1.6 + Math.PI)) * (0.4 + gait * 1.2));
      this.pose('LeftArm', sw * amp * 0.9, -drop);
      this.pose('RightArm', -sw * amp * 0.9, drop);
      this.pose('LeftForeArm', -(0.25 + gait * 0.9));
      this.pose('RightForeArm', -(0.25 + gait * 0.9));
    }
  }
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}
