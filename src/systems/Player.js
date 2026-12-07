import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { fetchBinary } from '../world/binary.js';
import { PLAYER, WORLD } from '../config/worldConfig.js';
import { ARENA } from '../config/arena.js';
import { WEAPONS, makeWeaponMesh, buildShield } from './Weapons.js';

const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpQ3 = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);
const clamp = THREE.MathUtils.clamp;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
/** Finalização com a pegada do arquivo: quanto o tridente desliza na mão (m, ao longo do cabo; negativo = para o cabo). */
const FIN_GRIP_SLIDE = -0.17;
// Velocidade (m/s) em que cada clipe do Mixamo foi gravado: serve para não deslizar os pés.
const WALK_NATURAL = 1.46, RUN_NATURAL = 4.16; // medido pelo pé de apoio (scripts/_feet.mjs)
/** Golpes: clipe, dano, instantes do clipe (0..1) em que o golpe acerta, alcance (m) e reação de quem apanha. */
export const ATTACKS = {
  // windows: trechos do clipe (0..1) em que o punho/cotovelo está em jogo — o golpe só acerta se a mão
  // (ou o antebraço) realmente encostar no corpo do alvo nesse trecho. bones: o que bate.
  punch: { cost: 8, dmg: 9, windows: [[0.2, 0.44], [0.52, 0.78]], bones: ['RightHand', 'LeftHand'], close: 0.78, reach: 1.9, speed: 1.35, cooldown: 0.6, strength: 1 },
  // Sem arma, o botão de soco alterna soco simples e jab-cross; a cotovelada alterna as duas cotoveladas.
  punchV: { variants: ['punch', 'jabCross'] },
  elbowV: { variants: ['elbow', 'elbowPunch'] },
  // Jab-cross (Mixamo, quadros 7–34): jab de esquerda (pico no quadro 13) e direto de direita (pico no 19–21).
  jabCross: { cost: 10, dmg: 7, windows: [[0.11, 0.3], [0.37, 0.56]], bones: ['LeftHand', 'RightHand'], close: 0.75, reach: 1.9, speed: 1.15, cooldown: 0.55, strength: 1.0 },
  // Cotovelada girando (Mixamo Elbow Punch, quadros 8–34): o cotovelo varre de 14 a 20 (pico no 16).
  elbowPunch: { cost: 12, dmg: 15, windows: [[0.22, 0.48]], bones: ['RightForeArm', 'RightHand'], close: 0.6, reach: 1.5, speed: 1.15, cooldown: 0.85, strength: 1.6 },
  // Joelhada (Mixamo Illegal Knee, quadros 8–40): o joelho sobe de 15 a 23 (topo no 22). Curta e forte.
  knee: { cost: 14, dmg: 16, windows: [[0.22, 0.5]], bones: ['RightLeg', 'RightUpLeg'], close: 0.5, reach: 1.2, speed: 1.1, cooldown: 0.9, strength: 1.7, push: 2.5 },
  // Uppercut (clipe Boxing): a mão sobe por baixo do queixo → quem apanha usa "Receive Uppercut To The Face".
  uppercut: { cost: 14, dmg: 13, windows: [[0.4, 0.62]], bones: ['LeftHand', 'RightHand'], head: true, close: 0.78, reach: 1.8, speed: 1.35, cooldown: 0.85, strength: 1.3 },
  // Chute (Kicking 1): empurra o inimigo para longe (pouco dano, muito empurrão).
  kick: { cost: 14, dmg: 6, windows: [[0.33, 0.63]], bones: ['LeftFoot', 'LeftLeg'], close: 0.9, reach: 2.0, speed: 1.35, cooldown: 0.9, strength: 1.4, push: 8 },
  // Armas (usam os clipes de elbow/punch; o acerto vem de pontos ao longo da própria arma).
  // Machado (Pro Melee Axe Pack): três golpes que se alternam; o machado segue a mão do clipe.
  // As janelas foram medidas pela velocidade da mão em cada clipe (o trecho rápido do golpe).
  axe: { variants: ['axeH', 'axeD', 'axeB'] },
  axeH: { clip: 'axHoriz', weapon: 'axe', cost: 20, dmg: 24, windows: [[0.44, 0.62]], close: 1.15, reach: 2.1, speed: 1.35, cooldown: 0.55, strength: 1.6, push: 3, hitR: 0.12 },
  axeD: { clip: 'axDown', weapon: 'axe', cost: 24, dmg: 30, windows: [[0.37, 0.58]], close: 1.1, reach: 2.0, speed: 1.3, cooldown: 0.65, strength: 1.9, push: 2, hitR: 0.12 },
  // Espadão (Great Sword Pack): pesado e lento, alcance maior.
  gsword: { variants: ['gsA', 'gsB', 'gsC'] },
  gsA: { clip: 'gsSlash', weapon: 'gsword', cost: 24, dmg: 28, windows: [[0.21, 0.74]], close: 1.3, reach: 2.4, speed: 1.15, cooldown: 0.6, strength: 1.8, push: 3, hitR: 0.1 },
  gsB: { clip: 'gsSlash3', weapon: 'gsword', cost: 26, dmg: 32, windows: [[0.39, 0.76]], close: 1.3, reach: 2.4, speed: 1.3, cooldown: 0.7, strength: 2.0, push: 3, hitR: 0.1 },
  gsC: { clip: 'gsAttack', weapon: 'gsword', cost: 28, dmg: 30, windows: [[0.5, 0.82]], close: 1.3, reach: 2.4, speed: 1.0, cooldown: 0.6, strength: 1.7, push: 2.5, hitR: 0.1 },
  // Espada e escudo (Sword and Shield Pack): golpes rápidos, dano menor.
  sword: { variants: ['swA', 'swB', 'swC'] },
  swA: { clip: 'swSlash', weapon: 'sword', cost: 14, dmg: 17, windows: [[0.42, 0.67]], close: 1.0, reach: 1.9, speed: 1.25, cooldown: 0.4, strength: 1.3, push: 1.5, hitR: 0.09 },
  swB: { clip: 'swSlash3', weapon: 'sword', cost: 15, dmg: 19, windows: [[0.5, 0.73]], close: 1.0, reach: 1.9, speed: 1.35, cooldown: 0.45, strength: 1.4, push: 1.5, hitR: 0.09 },
  swC: { clip: 'swAttack', weapon: 'sword', cost: 14, dmg: 16, windows: [[0.33, 0.7]], close: 1.0, reach: 1.9, speed: 1.1, cooldown: 0.4, strength: 1.2, push: 1.2, hitR: 0.09 },
  axeB: { clip: 'axBackhand', weapon: 'axe', cost: 20, dmg: 22, windows: [[0.42, 0.68]], close: 1.15, reach: 2.1, speed: 1.45, cooldown: 0.55, strength: 1.5, push: 3, hitR: 0.12 },
  // Só o tridente usa o clipe Double Dagger Stab (duas estocadas): uma janela de acerto para cada.
  // Tridente: golpes animados à mão (scripts/author-trident.mjs) — estocada, varrida baixa e golpe de cima.
  trident: { variants: ['trA', 'trB', 'trC'] },
  trA: { clip: 'trThrust', weapon: 'trident', cost: 16, dmg: 15, windows: [[0.33, 0.55]], close: 1.6, reach: 2.7, speed: 1.05, cooldown: 0.45, strength: 1.3, push: 1.5, hitR: 0.09 },
  trB: { clip: 'trSweep', weapon: 'trident', cost: 18, dmg: 12, windows: [[0.34, 0.5]], close: 1.5, reach: 2.6, speed: 1.05, cooldown: 0.5, strength: 1.4, push: 3, hitR: 0.1 },
  // Arremesso (tecla X): sem janela de acerto corpo a corpo; a lança sai da mão em `release` (fração do clipe).
  trThrow: { clip: 'trThrow', weapon: 'trident', throw: true, release: 0.43, cost: 20, dmg: 0, windows: [], close: 99, reach: 0, speed: 1.0, cooldown: 0.4, strength: 1 },
  trC: { clip: 'trStab', weapon: 'trident', cost: 22, dmg: 19, windows: [[0.42, 0.58]], close: 1.4, reach: 2.4, speed: 1.05, cooldown: 0.55, strength: 1.6, push: 1, hitR: 0.09 },
  elbow: { cost: 12, dmg: 15, windows: [[0.3, 0.6]], bones: ['RightForeArm', 'LeftForeArm', 'RightHand', 'LeftHand'], close: 0.62, reach: 1.6, speed: 1.3, cooldown: 0.9, strength: 1.5 },
};
/** Reações por golpe e altura do impacto (cabeça / corpo): coerentes com onde o golpe pegou. */
/**
 * O arco da arma durante o golpe, no referencial do personagem: `pitch` = para onde a ponta aponta
 * (0 = para cima, ~1,5 = para a frente, ~2 = para a frente e para baixo) e `off` = quanto a arma
 * recua/avança ao longo do próprio cabo (m). f = 0..1 do golpe. O clipe do corpo só dá o balanço.
 */
const ease = (t) => t * t * (3 - 2 * t);
const SWING = {
  axe: (f) => f < 0.3 ? { pitch: 0.5 - 1.5 * ease(f / 0.3), off: 0 } // levanta para trás
    : f < 0.52 ? { pitch: -1.0 + 3.1 * ease((f - 0.3) / 0.22), off: 0.06 } // golpe de cima para baixo
    : { pitch: 2.1 - 1.6 * ease(Math.min(1, (f - 0.52) / 0.4)), off: 0 }, // volta
  // Duas estocadas (clipe Double Dagger Stab): recua a lança, estoca, volta, e repete.
  trident: (f) => {
    const stab = (c) => {
      if (f < c - 0.2 || f > c + 0.26) return null;
      if (f < c - 0.02) { const u = ease((f - (c - 0.2)) / 0.18); return { pitch: 0.5 + 0.8 * u, off: -0.45 * u }; } // recua
      if (f < c + 0.08) { const v = ease((f - (c - 0.02)) / 0.1); return { pitch: 1.3 + 0.35 * v, off: -0.45 + 0.85 * v }; } // estocada
      const w = ease((f - (c + 0.08)) / 0.18); return { pitch: 1.65 - 1.15 * w, off: 0.4 - 0.4 * w }; // volta
    };
    return stab(0.38) ?? stab(0.84) ?? { pitch: 0.5, off: 0 };
  },
};
const REACTS = {
  // golpes de machado: reações fortes, do lado de onde o golpe veio
  axeH: { head: ['reactRight', 'bigHead'], body: ['reactRight', 'ribHit'] },
  axeD: { head: ['hitHead', 'reactGut'], body: ['reactGut'] },
  axeB: { head: ['reactLeft', 'hitFace'], body: ['reactLeft', 'reactGut'] },
  gsA: { head: ['reactRight', 'bigHead'], body: ['reactRight', 'ribHit', 'sideHit'] },
  gsB: { head: ['hitHead', 'reactLeft'], body: ['reactGut', 'reactLeft'] },
  gsC: { head: ['hitHead', 'reactGut'], body: ['reactGut'] },
  swA: { head: ['hitFace', 'headHit'], body: ['hitBody', 'takePunch'] },
  swB: { head: ['hitFace', 'reactRight'], body: ['hitBody', 'reactRight'] },
  swC: { head: ['hitHead'], body: ['hitBody', 'reactGut'] },
  trident: { head: ['hitFace'], body: ['hitBody', 'takePunch'] },
  trA: { head: ['hitFace', 'headHit'], body: ['reactGut', 'hitBody'] },
  trB: { head: ['reactRight', 'hitFace'], body: ['reactRight', 'hitBody'] },
  trC: { head: ['hitHead', 'reactGut'], body: ['reactGut'] },
  uppercut: { head: ['hitUppercut'], body: ['hitBody'] },
  kick: { head: ['hitBody'], body: ['hitBody', 'takePunch'] },
  punch: { head: ['headHit', 'hitFace', 'takePunch'], body: ['hitBody', 'takePunch'] },
  jabCross: { head: ['headHit', 'hitFace'], body: ['hitBody', 'sideHit'] },
  elbowPunch: { head: ['bigHead', 'hitHead'], body: ['ribHit', 'hitBody'] },
  knee: { head: ['bigHead'], body: ['ribHit', 'sideHit'] },
  elbow: { head: ['hitHead', 'hitFace'], body: ['hitBody'] },
};
/** Pegada no referencial da mão (clipes de arma do Mixamo): giro em volta do cabo e posição na palma (m). */
/** Escudo no antebraço esquerdo (referencial do osso, m e rad): costas do antebraço, perto do punho. */
const SHIELD = { x: 0, y: 0.17, z: -0.05, rx: 0, ry: Math.PI, rz: 0 };
const GRIP = { trident: { spin: 0, y: 0.085, z: 0.025 }, axe: { spin: 0, y: 0.085, z: 0.025 }, gsword: { spin: 0, y: 0.085, z: 0.025 }, sword: { spin: 0, y: 0.085, z: 0.025 } };
/**
 * Postura de cada arma (clipes do Mixamo): parado, andar nas 4 direções, correr, bloqueio, agachado.
 * `v` = velocidade (m/s) em que cada clipe de andar/correr foi gravado (para os pés não deslizarem).
 */
export const STYLES = {
  // Tridente: pernas dos clipes comuns (andar, de lado, para trás) e a parte de cima segurando a lança (trHold).
  trident: { idle: 'axIdle', walk: 'walk', walkB: 'axWalkB', walkL: 'strafeL', walkR: 'strafeR', run: 'run', runB: 'axRunB', block: 'trHold', hold: 'trHold', crouch: 'crouchIdle', v: { walk: 1.46, walkB: 0.93, walkL: 1.6, walkR: 1.64, run: 4.16, runB: 1.74 } },
  axe: { idle: 'axIdle', walk: 'axWalk', walkB: 'axWalkB', walkL: 'axWalkL', walkR: 'axWalkR', run: 'axRun', runB: 'axRunB', block: 'axBlock', blockHit: 'axBlockHit', crouch: 'axCrouchIdle', v: { walk: 0.94, walkB: 0.93, walkL: 0.96, walkR: 1.18, run: 2.31, runB: 1.74 } },
  gsword: { idle: 'gsIdle', walk: 'gsWalk', walkB: 'gsWalkB', walkL: 'gsWalkL', walkR: 'gsWalkR', run: 'gsRun', runB: 'gsRunB', block: 'gsBlock', crouch: 'gsCrouchIdle', v: { walk: 1.04, walkB: 0.84, walkL: 0.94, walkR: 1.10, run: 4.09, runB: 2.37 } },
  sword: { idle: 'swIdle', walk: 'swWalk', walkB: 'swWalkB', walkL: 'swWalkL', walkR: 'swWalkR', run: 'swRun', runB: 'swRunB', block: 'swBlock', blockHit: 'swBlockHit', crouch: 'swCrouchIdle', v: { walk: 1.35, walkB: 1.04, walkL: 0.99, walkR: 1.21, run: 3.96, runB: 4.01 } },
};
const STYLE_LOOPS = Object.values(STYLES).filter(Boolean).flatMap((st) => ['idle', 'walk', 'walkB', 'walkL', 'walkR', 'run', 'runB', 'crouch'].map((k) => st[k]));
/**
 * Esquivas (Mixamo Dodging). O corpo anda pela curva do quadril gravada no clipe (anims.json → root), não por
 * velocidade fixa: os pés ficam plantados quando a animação planta. inv = trecho invencível (fração do clipe);
 * o resto é recuperação punível. side = deslocamento lateral (m) da esquiva para o lado. DODGE_COOL = espera depois (anti-spam).
 */
const DODGES = {
  back: { clip: 'dodgeBack', speed: 1.5, cost: 18, inv: [0.05, 0.55] },
  in: { clip: 'dodgeIn', speed: 1.35, cost: 14, inv: [0.06, 0.55] },
  duck: { clip: 'dodgeDuck', speed: 1.35, cost: 12, inv: [0.08, 0.55], side: 0.4 },
};
const DODGE_COOL = 0.3;
/** Clipes em loop (o resto toca uma vez). ax* = com o machado na mão. */
const LOOPED = [...STYLE_LOOPS, 'crouchIdle', 'sneakL', 'sneakR', 'idle', 'walk', 'run', 'strafeL', 'strafeR', 'strafeRunL', 'strafeRunR', 'fallIdle', 'axIdle', 'axWalk', 'axWalkB', 'axWalkL', 'axWalkR', 'axRun', 'axRunB'];
/** Camadas só da parte de cima do corpo (por cima de andar/parado). */
const UPPER = [...new Set(['block', ...Object.values(STYLES).flatMap((st) => [st.block, st.hold].filter(Boolean))])];
const ONESHOTS = ['punch', 'elbow', 'hitBody', 'hitHead', 'hitFace', 'takePunch', 'throwAgg', 'throwVic', 'spearAgg', 'spearVic'];
/**
 * Finalização "Arremesso de ombro" (dois clipes do Mixamo feitos juntos: agressor e vítima).
 * Os dois clipes compartilham o mesmo referencial: o jogo só precisa pôr os dois personagens
 * no mesmo ponto/giro e tocar os dois clipes ao mesmo tempo. `t0` = onde começa (s, no clipe
 * recortado: já é o contato, a vítima a ~1,4 m), `landing` = quando a vítima bate no chão.
 */
export const FINISHER = { agg: 'throwAgg', vic: 'throwVic', t0: 0.35, landing: 2.2, speed: 1.0, dmg: 40, hp: 40, range: 1.9, hold: 1.1 };
/**
 * Finalização com a lança (só com o tridente na mão): lançada e queda, convertida do esqueleto Unreal
 * (scripts/retarget-unreal.mjs, agressor e vítima no mesmo referencial). `landing` = a ponta da lança entra na vítima (estocada de cima, ~4,6 s no clipe).
 */
export const FINISHER_SPEAR = { agg: 'spearAgg', vic: 'spearVic', t0: 0, knock: 0.7, landing: 4.6, speed: 1.0, dmg: 40, hp: 40, range: 1.9, hold: 1.6, weapon: 'trident' };
/** Parado: de vez em quando olha em volta (nervoso) ou por cima do ombro. */
const LOOKS = ['look1', 'look2', 'look3', 'look4', 'look5', 'look6'];
/** Clipes longos demais: a reação termina antes (o personagem já voltou à posição de luta). */
const MAX_DUR = { takePunch: 1.6 };
// Reações fortes (golpe pesado): pancada na cabeça, nas costelas e de lado (esta com deslocamento do clipe).
const HEAVY_REACT = { head: 'bigHead', body: 'ribHit', side: 'sideHit' };
const REACT_SPEED = { headHit: 1.15, bigHead: 1.1, ribHit: 1.1, sideHit: 1.1 };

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
    this.knock = new THREE.Vector3(); // empurrão de golpes (decai com o atrito; não é apagado pela vontade de andar)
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
    this.isBot = false;
    this.fighters = []; // todos os lutadores (para os golpes acharem alvos)
    this.attack = null; // golpe em andamento { name, t, dur, next }
    this.react = null; // reação a um golpe { name, t, dur }
    this.limp = false; // caído por golpe (sem convulsão)
    this.bridges = null;
    this.weapon = null; this.pickups = null; this.lieSign = 1;
    this.stamina = 100; this.staminaT = 0; this.tiredT = 0; // fôlego: golpes e corrida gastam, descansando volta
    this.runLean = 0; this.stepDist = 0; this.headW = 0;
    this.fin = null; // finalização em andamento (agressor ou vítima)
    this.guardWant = false; this.guardW = 0; this.guardBreak = 0; // guarda (bloqueio)
    this.combat = null; // efeitos do combate (som, partículas, hit-stop)
    this.dmgMul = 1; // multiplicador do dano que causa (o bot de teste bate mais fraco)
    this.attackCool = 0; // espera (s) até poder bater de novo
    this.turnTo = null; // direção para onde o corpo gira durante golpes e reações
  }

  /** Chão sob (x, z): o terreno, ou o tabuleiro de uma ponte quando o corpo está em cima dela. */
  groundAt(x, z) {
    const g = this.terrain.heightAt(x, z);
    const d = this.bridges?.deckHeightAt(x, z);
    return d != null && this.pos.y >= d - 0.7 ? Math.max(g, d) : g;
  }

  /** Lê o FBX e as animações uma vez só; cada lutador usa uma cópia. */
  static async loadAsset(url) {
    if (Player._asset) return Player._asset;
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const fbx = new FBXLoader().parse(await fetchBinary(url), base);
    // Escala para 1,8 m de altura (o FBX do Mixamo vem em centímetros).
    const box = new THREE.Box3().setFromObject(fbx);
    fbx.scale.multiplyScalar(PLAYER.height / (box.max.y - box.min.y));
    fbx.updateMatrixWorld(true);
    fbx.position.y -= new THREE.Box3().setFromObject(fbx).min.y;
    const data = await (await fetch(base + 'anims.json')).json().catch(() => null);
    // pegada da arma na mão quadro a quadro, para clipes que trazem a arma (scripts/weapon-grip-unreal.mjs)
    const grips = await (await fetch(base + 'grips.json')).json().catch(() => ({}));
    return (Player._asset = { fbx, data, grips });
  }

  async load(url, { tint = null } = {}) {
    const { fbx: src, data, grips } = await Player.loadAsset(url);
    this.grips = grips ?? {};
    const fbx = cloneSkinned(src);
    fbx.traverse((o) => {
      if (o.isBone) {
        // O FBX traz um osso "fantasma" com o mesmo nome dentro de cada osso: vale o primeiro (o verdadeiro).
        const key = o.name.replace('mixamorig:', '').replace('mixamorig', '');
        if (!(key in this.bones)) this.bones[key] = o;
      }
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
          const c = m.clone();
          if (c.map) c.map.colorSpace = THREE.SRGBColorSpace;
          c.shininess = 20;
          if (tint) c.color.set(tint);
          return c;
        });
        o.material = Array.isArray(o.material) ? mats : mats[0];
      }
    });
    for (const [n, b] of Object.entries(this.bones)) this.rest[n] = b.quaternion.clone();
    this.hipsRestPos = this.bones.Hips?.position.clone();

    this.pivot.add(fbx);
    this.model = fbx;
    this.setupClips(data);
    // Orientação da mão na pose parada (a arma é alinhada em relação a ela, não à pose em T).
    if (this.mixer) { this.mixer.update(0); this.root.updateMatrixWorld(true); }
    this.handRestQ = (this.bones.RightHand ?? fbx).getWorldQuaternion(new THREE.Quaternion());
    this.hasBones = !!(this.bones.Hips && this.bones.LeftUpLeg && this.bones.LeftArm);
  }

  /** Andar, correr, socos e reações: animações do Mixamo extraídas para anims.json. */
  setupClips(data) {
    this.mixer = null;
    if (!data) return;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.w = {}; // peso atual de cada clipe (muda aos poucos: transições suaves)
    for (const k of Object.keys(data)) {
      if (UPPER.includes(k)) continue; // entra abaixo, só com a parte de cima do corpo
      const a = this.mixer.clipAction(THREE.AnimationClip.parse(data[k]));
      if (!LOOPED.includes(k)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } // o resto toca uma vez
      if (data[k].root) a.getClip().root = data[k].root; // curva do quadril (cm, 30 q/s) que o jogo reaplica ao corpo
      a.play();
      this.w[k] = k === 'idle' ? 1 : 0;
      a.setEffectiveWeight(this.w[k]);
      this.actions[k] = a;
    }
    // Bloqueio: só a parte de cima do corpo (braços/tronco/cabeça), em loop, por cima de andar/parado.
    for (const k of UPPER) {
      if (!data[k]) continue;
      const ub = THREE.AnimationClip.parse(data[k]);
      ub.tracks = ub.tracks.filter((t) => !/mixamorig(Hips|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg|LeftFoot|RightFoot|LeftToeBase|RightToeBase|LeftToe_End|RightToe_End)\./.test(t.name));
      const a = this.mixer.clipAction(ub); a.setLoop(THREE.LoopRepeat); a.play(); a.setEffectiveWeight(0);
      this.actions[k] = a; this.w[k] = 0;
    }
    this.look = null; this.idleT = 0; this.nextLook = 3 + Math.random() * 3;
    this.snap = null; this.blend = 1; this.lastMode = null;
    this.last = {};
    for (const n in this.bones) this.last[n] = this.bones[n].quaternion.clone();
  }

  get busy() { return !!(this.attack || this.react || this.fin || this.dodge); }

  /** Pede uma esquiva (tecla Z): a direção sai do movimento no próximo update. */
  requestDodge() { this.dodgeWant = 0.25; }

  /**
   * Começa a esquiva. Para trás (segurando para trás ou parado): pulo de ~2 m. Para a frente: entra abaixado.
   * Para os lados: abaixa saindo ~0,4 m para o lado. Durante `inv` (fração do clipe) os golpes não pegam.
   */
  startDodge(kind, side = 0) {
    const D = DODGES[kind];
    if (!D || !this.actions?.[D.clip] || this.busy || this.dodgeCool > 0 || this.stun > 0 || this.frozen || !this.alive || this.swimming || !this.onGround) return false;
    if (this.stamina < D.cost) { this.tiredT = 0.6; return false; }
    const st = this.startOneShot(D.clip, D.speed);
    if (!st) return false;
    this.stamina -= D.cost; this.staminaT = 0.9;
    this.crouch = false; this.guardW = 0;
    // Curva do quadril (unidades do osso → metros). Esquiva lateral: o clipe abaixa dando um passo de ~0,2 m para
    // um lado. Para esse lado, escala a curva até `side` m (o passo leva o corpo; pouco deslize). Para o outro, o
    // passo iria na contramão (espelhar = pés patinando 4 cm/quadro): troca o x da curva por um deslocamento
    // suave e menor (60%), espalhado no clipe todo, que fica abaixo de ~2 cm/quadro.
    const root = Player._asset?.data?.[D.clip]?.root, s = this.model.scale.x;
    let sx = s, ease = 0;
    if (root && D.side && side && root.x.at(-1)) {
      if (Math.sign(root.x.at(-1)) === side) sx = (side * D.side) / root.x.at(-1);
      else { sx = 0; ease = side * D.side * 0.6; }
    }
    this.dodge = { ...D, kind, name: D.clip, t: 0, dur: st.dur, root, sx, sz: s, ease, yaw: this.yaw };
    this.forceSnap = 0.1;
    this.audio?.whoosh?.(0.7);
    return true;
  }

  /** Está no trecho invencível da esquiva? */
  get dodging() { const d = this.dodge; if (!d) return false; const f = d.t / d.dur; return f >= d.inv[0] && f <= d.inv[1]; }
  get alive() { return this.deadT <= 0; }

  startOneShot(name, speed = 1) {
    const a = this.actions?.[name];
    if (!a) return null;
    a.reset(); a.timeScale = speed; a.play();
    return { name, t: 0, dur: Math.min(a.getClip().duration / speed, MAX_DUR[name] ?? Infinity) };
  }

  /** Agacha / levanta (tecla C). Só no chão, fora d'água e com o corpo livre. */
  toggleCrouch() {
    if (this.crouch) { this.crouch = false; return; }
    if (!this.onGround || this.swimming || this.busy || this.stun > 0 || !this.alive || this.frozen || !this.actions?.crouchIdle) return;
    this.crouch = true;
  }

  /** Começa um soco ('punch') ou cotovelada ('elbow'). `aimYaw` vira o corpo para o alvo. */
  tryAttack(kind, aimYaw = null) {
    const vs = ATTACKS[kind]?.variants;
    if (vs) { // alterna os golpes (sem repetir o último)
      const opts = vs.filter((v) => v !== this.lastVariant && this.actions?.[ATTACKS[v].clip]);
      if (!opts.length) return false;
      kind = opts[Math.floor(Math.random() * opts.length)];
    }
    const spec = ATTACKS[kind];
    if (spec && this.crouch) this.crouch = false; // golpe levanta
    if (!spec || this.attackCool > 0 || this.busy || this.stun > 0 || this.frozen || !this.alive || this.swimming || !this.onGround || !this.mixer) return false;
    if (spec.weapon && this.weapon?.type !== spec.weapon) return false; // sem a arma na mão
    if (this.stamina < spec.cost * 0.5) { this.tiredT = 0.6; return false; } // sem fôlego
    const clip = spec.clip ?? kind;
    const st = this.startOneShot(clip, spec.speed);
    if (!st) return false;
    this.stamina = Math.max(0, this.stamina - spec.cost); this.staminaT = 0.9;
    if (aimYaw !== null) this.turnTo = aimYaw; // gira aos poucos, sem estalo
    this.attack = { ...st, kind, landed: [] };
    if (vs) this.lastVariant = kind;
    this.audio?.whoosh?.(spec.strength);
    return true;
  }

  /** Arremessa o tridente (tecla X): mira no inimigo mais perto à frente, até 25 m. */
  tryThrow() {
    if (this.weapon?.type !== 'trident' || !this.actions?.trThrow) return false;
    const t = this.nearestEnemy(25, Math.cos(0.6));
    const ok = this.tryAttack('trThrow', t ? Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z) : null);
    if (ok) this.attack.aim = t;
    return ok;
  }

  /** O ataque da vez: a arma na mão, se houver, senão o soco. */
  get mainAttack() { return this.weapon?.type ?? 'punchV'; }

  /** Pega uma arma (de um pickup): vai para a mão direita. */
  equip(type, models) {
    if (!this.bones.RightHand) return false;
    const mesh = makeWeaponMesh(models, type);
    if (!mesh) return false;
    this.unequip(false);
    // a arma fica de cabeça para cima na pose em T e inclinada um pouco para a frente; segue a mão
    const holder = new THREE.Group();
    const ws = this.bones.RightHand.getWorldScale(new THREE.Vector3()).x || this.model.scale.x;
    holder.scale.setScalar(1 / ws);
    if (STYLES[type] && this.actions?.[STYLES[type].idle]) {
      // Clipes do pacote de machado: a mão já faz a pegada. O cabo atravessa o punho fechado
      // (eixo X da mão: do mindinho para o indicador), com a cabeça do lado do polegar,
      // no meio da palma (um pouco para dentro dos dedos e para fora da palma).
      const gp = GRIP[type];
      holder.quaternion.setFromEuler(new THREE.Euler(gp.spin, 0, -Math.PI / 2, 'ZXY'));
      holder.position.set(0, gp.y / ws, gp.z / ws);
    } else {
      const qWorld = new THREE.Quaternion().setFromAxisAngle(AX, 0.5);
      holder.quaternion.copy(this.handRestQ).invert().multiply(qWorld);
      holder.position.set(0, 0.03 / ws, 0);
    }
    holder.add(mesh);
    this.bones.RightHand.add(holder);
    this.weapon = { type, holder, models, baseQ: holder.quaternion.clone(), basePos: holder.position.clone(), ws, swingW: 0 };
    if (WEAPONS[type].shield && this.bones.LeftForeArm) { // escudo preso no antebraço esquerdo
      const sh = new THREE.Group(), lws = this.bones.LeftForeArm.getWorldScale(new THREE.Vector3()).x || ws;
      sh.scale.setScalar(1 / lws);
      sh.add(models?.shield?.object ? models.shield.object.clone() : buildShield());
      sh.quaternion.setFromEuler(new THREE.Euler(SHIELD.rx, SHIELD.ry, SHIELD.rz));
      sh.position.set(SHIELD.x / lws, SHIELD.y / lws, SHIELD.z / lws);
      this.bones.LeftForeArm.add(sh);
      this.weapon.shield = sh;
    }
    this.hud?.setWeapon?.(WEAPONS[type].label);
    return true;
  }

  /** Larga a arma; `drop` devolve o tipo para virar pickup no chão. */
  unequip(drop = true) {
    const w = this.weapon;
    if (!w) return null;
    w.holder.parent?.remove(w.holder);
    w.shield?.parent?.remove(w.shield);
    this.weapon = null;
    this.hud?.setWeapon?.('');
    return drop ? w.type : null;
  }

  /** Durante o golpe de arma, a arma percorre o arco definido em SWING (em vez de seguir só a mão). */
  applyWeaponSwing(dt) {
    const w = this.weapon;
    if (!w) return;
    const a = this.attack, spec = a && ATTACKS[a.kind];
    const on = !!(spec?.weapon && a && SWING[a.kind]);
    w.swingW += ((on ? 1 : 0) - w.swingW) * (1 - Math.exp(-18 * dt));
    // Finalização com a arma do clipe: a arma segue a pegada gravada no arquivo original (gira na mão para a estocada).
    const gr = this.fin?.role === 'agg' && this.grips?.[this.fin.name];
    w.finW = Math.min(1, Math.max(0, (w.finW ?? 0) + (gr ? dt : -dt) / 0.2));
    if (gr) w.finGrip = { gr, t: this.actions[this.fin.name].time };
    if (w.finW > 0 && w.finGrip) {
      const { gr: G, t } = w.finGrip, ts = G.times;
      let i = 0; while (i < ts.length - 2 && ts[i + 1] <= t) i++;
      const k = clamp((t - ts[i]) / Math.max(1e-6, ts[i + 1] - ts[i]), 0, 1);
      const qa = tmpQ.fromArray(G.q, i * 4), qb = tmpQ2.fromArray(G.q, i * 4 + 4), q = qa.slerp(qb, k);
      const p = tmpV.set(G.p[i * 3] + (G.p[i * 3 + 3] - G.p[i * 3]) * k, G.p[i * 3 + 1] + (G.p[i * 3 + 4] - G.p[i * 3 + 1]) * k, G.p[i * 3 + 2] + (G.p[i * 3 + 5] - G.p[i * 3 + 2]) * k);
      const e = w.finW * w.finW * (3 - 2 * w.finW);
      w.holder.quaternion.copy(w.baseQ).slerp(q, e);
      // o tridente é ~0,17 m mais comprido da mão à ponta que a lança do arquivo: desliza no cabo (a ponta não entra no chão)
      p.addScaledVector(tmpV2.set(0, FIN_GRIP_SLIDE / w.ws, 0).applyQuaternion(q), 1);
      w.holder.position.copy(w.basePos).lerp(p, e);
      if (w.finW >= 1 || gr) return;
    } else if (!gr) w.finGrip = null;
    if (w.swingW < 0.01) { if (!(w.finW > 0)) { w.holder.quaternion.copy(w.baseQ); w.holder.position.copy(w.basePos); } return; }
    const sw = (SWING[a?.kind] ?? SWING[w.type])?.(SWING[a?.kind] ? a.t / a.dur : 1) ?? { pitch: 0.5, off: 0 };
    const hand = this.bones.RightHand;
    this.pivot.updateMatrixWorld(true);
    hand.updateWorldMatrix(true, false);
    const qh = hand.getWorldQuaternion(tmpQ), qp = this.pivot.getWorldQuaternion(tmpQ2);
    const qLocal = tmpQ3.copy(qh).invert().multiply(qp).multiply(new THREE.Quaternion().setFromAxisAngle(AX, sw.pitch));
    w.holder.quaternion.copy(w.baseQ).slerp(qLocal, w.swingW);
    w.holder.position.copy(w.basePos).add(new THREE.Vector3(0, (sw.off / w.ws) * w.swingW, 0).applyQuaternion(w.holder.quaternion));
  }

  /** Pontos da parte que machuca da arma, no mundo. */
  weaponPoints() {
    const w = this.weapon, [a, b] = WEAPONS[w.type].strike, pts = this._wp ??= [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    w.holder.updateWorldMatrix(true, false);
    pts.forEach((p, i) => { p.set(0, a + (b - a) * (i / (pts.length - 1)), 0).applyMatrix4(w.holder.matrixWorld); });
    return pts;
  }

  /** Alvo mais próximo à frente (para acertar o golpe e para a mira assistida). */
  nearestEnemy(maxDist, coneCos = -1) {
    let best = null, bd = maxDist;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    for (const f of this.fighters) {
      if (f === this || !f.alive) continue;
      const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > bd || Math.abs(f.pos.y - this.pos.y) > 2) continue;
      if (coneCos > -1 && (dx * fx + dz * fz) / (d || 1) < coneCos) continue;
      best = f; bd = d;
    }
    return best;
  }

  /** Posição (cm, no espaço do FBX) do quadril do clipe no instante t. */
  static hipsAt(clip, t) {
    const tr = clip.tracks.find((k) => k.name.endsWith('Hips.position')), ts = tr.times, v = tr.values;
    let i = 0;
    while (i < ts.length - 2 && ts[i + 1] <= t) i++;
    const k = clamp((t - ts[i]) / Math.max(1e-6, ts[i + 1] - ts[i]), 0, 1);
    return new THREE.Vector3(v[i * 3] + (v[i * 3 + 3] - v[i * 3]) * k, v[i * 3 + 1] + (v[i * 3 + 4] - v[i * 3 + 1]) * k, v[i * 3 + 2] + (v[i * 3 + 5] - v[i * 3 + 2]) * k);
  }

  /** Dá para finalizar? (inimigo à frente, perto, com pouca vida, e nós livres). Devolve o alvo. */
  /** Qual finalização: com o tridente na mão, a da lança; senão o arremesso de ombro. */
  get finisherSpec() { return this.weapon?.type === 'trident' && this.actions?.spearAgg ? FINISHER_SPEAR : FINISHER; }

  finishTarget() {
    const F = this.finisherSpec;
    if (!this.alive || this.busy || this.stun > 0 || this.frozen || !this.onGround || this.swimming || !this.actions?.[F.agg]) return null;
    const t = this.nearestEnemy(F.range, Math.cos(1.0));
    if (!t || t.fin || t.stun > 0 || !t.onGround || t.swimming || t.health > F.hp || !t.actions?.[F.vic]) return null;
    return t;
  }

  /** Finalização: este personagem é o agressor, `v` é a vítima. */
  tryFinisher() {
    const v = this.finishTarget();
    if (!v) return false;
    const F = this.finisherSpec, ca = this.actions[F.agg], cv = v.actions[F.vic];
    const s = this.model.scale.x; // cm do FBX → metros
    const A0 = Player.hipsAt(ca.getClip(), F.t0).multiplyScalar(s), V0 = Player.hipsAt(cv.getClip(), F.t0).multiplyScalar(s);
    const ang = (x, z) => Math.atan2(x, z);
    const theta = ang(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - ang(V0.x - A0.x, V0.z - A0.z);
    const rot = (x, z) => [x * Math.cos(theta) + z * Math.sin(theta), -x * Math.sin(theta) + z * Math.cos(theta)];
    const [rax, raz] = rot(A0.x, A0.z), [rvx, rvz] = rot(V0.x, V0.z);
    const T = new THREE.Vector3(this.pos.x - rax, 0, this.pos.z - raz);
    // Onde cada um termina (quadril no fim do clipe): se sair da arena (campo de força) ou cair dentro de um
    // obstáculo, a cena toda se desloca um pouco no começo (senão o corpo pula ou leva choque quando volta ao controle).
    const aggOff = new THREE.Vector3();
    {
      const lim = ARENA.radius - PLAYER.radius - 0.4, sh = new THREE.Vector3(), q = new THREE.Vector3();
      for (let it = 0; it < 3; it++) {
        let best = null;
        for (const c of [ca.getClip(), cv.getClip()]) {
          const h = Player.hipsAt(c, c.duration).multiplyScalar(s), [ex, ez] = rot(h.x, h.z);
          q.set(T.x + sh.x + ex, 0, T.z + sh.z + ez);
          const x0 = q.x, z0 = q.z, d = Math.hypot(q.x, q.z);
          if (d > lim) { q.x *= lim / d; q.z *= lim / d; }
          q.y = this.terrain.heightAt(q.x, q.z); this.collisions?.resolve(q, PLAYER.radius);
          const dx = q.x - x0, dz = q.z - z0;
          if (dx * dx + dz * dz > 1e-6 && (!best || Math.hypot(dx, dz) > Math.hypot(best[0], best[1]))) best = [dx, dz];
        }
        if (!best) break;
        sh.x += best[0]; sh.z += best[1];
      }
      T.add(sh); aggOff.set(-sh.x, 0, -sh.z);
    }
    // a vítima começa onde o clipe quer: o desvio some em ~0,3 s (sem estalo)
    const off = new THREE.Vector3(v.pos.x - (T.x + rvx), 0, v.pos.z - (T.z + rvz));
    const dur = (ca.getClip().duration - F.t0) / F.speed;
    const mk = (role, who, name, other, offset) => {
      who.attack = null; who.react = null; who.guardW = 0; who.vel.set(0, 0, 0); who.turnTo = null;
      const a = who.actions[name]; a.reset(); a.time = F.t0; a.timeScale = F.speed; a.play();
      who.fin = { role, name, t: 0, dur, T, theta, off: offset, other, hit: false, y: who.pos.y, s, clip: a.getClip(), F };
      // Os dois começam já no clipe: agachado, olhar em volta e camadas antigas (a de segurar a arma pesa 8)
      // zeradas; o blendPose faz a transição suave da pose anterior para a do clipe.
      who.crouch = false; who.look = null;
      for (const n in who.w) { who.w[n] = n === name ? 1 : 0; who.actions[n].setEffectiveWeight(who.w[n]); }
      who.forceSnap = 0.15;
      if (role === 'agg') {
        // o giro até a direção do clipe é suave (0,25 s), em volta do próprio quadril (o corpo não pula de lado)
        who.fin.yaw0 = who.yaw; who.fin.A0 = A0.clone();
      }
    };
    mk('agg', this, F.agg, v, aggOff);
    mk('vic', v, F.vic, this, off);
    this.audio?.whoosh?.(1.2);
    return true;
  }

  /** Um quadro da finalização: os dois clipes tocam juntos, o corpo fica preso ao ponto comum. */
  stepFinisher(dt) {
    const f = this.fin;
    f.t += dt;
    this.yaw = f.theta; this.turnTo = null; this.speedNow = 0;
    const k = Math.exp(-f.t * 9);
    this.root.position.set(f.T.x + f.off.x * k, f.y, f.T.z + f.off.z * k);
    if (f.role === 'agg' && f.yaw0 != null && f.t < 0.25) {
      const e = f.t / 0.25, u = 1 - e * e * (3 - 2 * e);
      const d = ((f.yaw0 - f.theta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const y = f.theta + d * u, a = f.A0, c0 = Math.cos(f.theta), s0 = Math.sin(f.theta), c1 = Math.cos(y), s1 = Math.sin(y);
      // quadril (clipe em t0) no mesmo lugar com o giro y que com o giro final
      this.yaw = y;
      this.root.position.x += (a.x * c0 + a.z * s0) - (a.x * c1 + a.z * s1);
      this.root.position.z += (-a.x * s0 + a.z * c0) - (-a.x * s1 + a.z * c1);
    }
    // Vítima: o impacto no chão (dano e efeitos).
    const F = f.F ?? FINISHER;
    // primeiro golpe (só efeito: faíscas e som na cabeça, a vítima cai); o dano vem no golpe final (landing)
    if (f.role === 'vic' && F.knock && !f.knocked && f.t * F.speed >= F.knock - F.t0) {
      f.knocked = true;
      const p = new THREE.Vector3(); (this.bones.Head ?? this.bones.Spine2 ?? this.root).getWorldPosition(p);
      this.combat?.hit({ point: p, strength: 1.6, victim: this, attacker: f.other, blocked: false, head: true });
    }
    if (f.role === 'vic' && !f.hit && f.t * F.speed >= F.landing - F.t0) {
      f.hit = true;
      // faíscas onde a lança entra (o peito), não na altura do joelho
      const p = new THREE.Vector3();
      if (this.bones.Spine1 || this.bones.Spine) (this.bones.Spine1 || this.bones.Spine).getWorldPosition(p); else p.copy(this.pos).setY(this.pos.y + 1.2);
      this.hurt(F.dmg, 'combat', f.other);
      this.combat?.hit({ point: p, strength: 2.2, victim: this, attacker: f.other, blocked: false });
    }
    const total = f.dur + (f.role === 'vic' && this.alive ? F.hold : 0);
    if (f.role === 'vic' && !this.alive && f.t >= f.dur) {
      // vítima morta: o corpo fica na pose final do clipe (sem pular para a queda por código) até renascer
      this.actions[f.name].paused = true;
      this.deadT -= dt;
      if (this.deadT <= 0) { // renasce direto em pé no ponto de partida (sem passar pelo endFinisher, que
        // levaria o corpo para o fim do clipe e o faria "levantar do chão" no ponto de renascer)
        const a = this.actions[f.name]; a.paused = false; a.stop(); this.w[f.name] = 0; a.setEffectiveWeight(0);
        this.fin = null; this.respawn(); this.animate(dt, false, false); return;
      }
    } else if (f.t >= total) this.endFinisher();
    else if (f.t >= f.dur) { // clipe acabou: segura a última pose (o corpo no chão)
      const a = this.actions[f.name]; a.paused = true;
    }
    this.animate(dt, false, false);
    // A câmera e quem mais precisar seguem o corpo de verdade (o quadril se afasta do ponto comum).
    if (this.bones.Hips) { this.bones.Hips.getWorldPosition(tmpV); this.pos.x = tmpV.x; this.pos.z = tmpV.z; }
  }

  /** Fim: o corpo passa a valer onde o quadril terminou e a pose levanta suave. */
  endFinisher() {
    const f = this.fin;
    const a = this.actions[f.name]; a.paused = false;
    const h = Player.hipsAt(f.clip, f.clip.duration).multiplyScalar(f.s);
    const c = Math.cos(f.theta), sn = Math.sin(f.theta);
    this.pos.x = f.T.x + h.x * c + h.z * sn; this.pos.z = f.T.z - h.x * sn + h.z * c;
    if (f.role === 'agg') {
      // não termina dentro de obstáculo nem além do campo de força (senão leva choque logo ao voltar)
      this.collisions?.resolve(this.pos, PLAYER.radius);
      const lim = ARENA.radius - PLAYER.radius - 0.05, d = Math.hypot(this.pos.x, this.pos.z);
      if (d > lim) { this.pos.x *= lim / d; this.pos.z *= lim / d; }
      // em cima do corpo caído: dá um passo para fora (suave, pelo empurrão que decai e respeita colisões)
      const o = f.other, B = o.bones;
      if (o.hasBones) {
        let px = 0, pz = 0;
        for (const n of ['Hips', 'Spine2', 'Head', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot']) {
          if (!B[n]) continue;
          B[n].getWorldPosition(tmpV);
          const dx = this.pos.x - tmpV.x, dz = this.pos.z - tmpV.z, dd = Math.hypot(dx, dz), need = 0.55;
          if (dd < need) { const m = (need - dd) / (dd || 1); px += (dd ? dx : -Math.sin(this.yaw)) * m; pz += (dd ? dz : -Math.cos(this.yaw)) * m; }
        }
        const pl = Math.hypot(px, pz);
        if (pl > 0.6) { px *= 0.6 / pl; pz *= 0.6 / pl; }
        this.knock.set(px * 4.5, 0, pz * 4.5);
      }
    }
    this.pos.y = this.groundAt(this.pos.x, this.pos.z);
    this.vel.set(0, 0, 0);
    if (f.role === 'agg' && this.bones.Hips && this.rest.Hips) {
      // o corpo passa a olhar para onde o quadril do clipe terminou virado (sem girar de repente para a vítima);
      // a pose guardada para a mistura gira junto, para o corpo não pular de lado
      const q = this.bones.Hips.quaternion.clone().multiply(this.rest.Hips.clone().invert());
      const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(q), d = Math.atan2(fw.x, fw.z);
      this.yaw = f.theta + d; this.turnTo = null;
      this.last.Hips?.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -d));
      this.pivot.rotation.y = this.yaw;
    } else this.turnTo = Math.atan2(f.other.pos.x - this.pos.x, f.other.pos.z - this.pos.z);
    this.fin = null;
    this.forceSnap = 0.5; // levanta (ou volta ao normal) misturando a pose em 0,5 s
    this.root.position.copy(this.pos);
  }

  /**
   * Distância do ponto até a superfície do corpo (negativa = dentro). Corpo justo, por partes:
   * pernas finas, tronco, cabeça — antes era um cilindro gordo do pé à cabeça e o soco "acertava o ar".
   */
  bodyGap(p) {
    const x = this.pos.x, z = this.pos.z, h = (p.y - this.pos.y) / (this.crouch ? 0.7 : 1); // agachado: corpo mais baixo
    const dh = Math.hypot(p.x - x, p.z - z);
    if (h > 1.47) return Math.hypot(dh, h - 1.6) - 0.13; // cabeça (esfera)
    if (h < 0.05) return Math.hypot(dh, 0.05 - h) - 0.15;
    return dh - (h < 0.9 ? 0.16 : 0.23); // pernas / tronco
  }

  /** O ponto toca o corpo? */
  hitTest(p, r = 0.1) { return this.bodyGap(p) <= r; }

  /**
   * O membro passou pelo corpo entre o quadro anterior e este? Testa o caminho todo
   * (golpe rápido não atravessa sem contar) e devolve o ponto do contato ou null.
   */
  sweepHit(prev, cur, r) {
    const q = this._sq ??= new THREE.Vector3();
    const n = prev ? 6 : 1;
    for (let i = 1; i <= n; i++) {
      if (prev) q.lerpVectors(prev, cur, i / n); else q.copy(cur);
      if (this.bodyGap(q) <= r) return q.clone();
    }
    return null;
  }

  /** Avança golpe/reação: o golpe acerta quando a mão/cotovelo encosta no corpo do alvo (ou erra). */
  updateCombat(dt) {
    const dg = this.dodge;
    if (dg) {
      dg.t += dt;
      if (dg.root) { // o clipe não traz o andar: velocidade = derivada da curva do quadril, no próximo quadro
        const at = (arr, ct) => { const i = Math.min(Math.max(ct * dg.root.fps, 0), arr.length - 1), i0 = Math.floor(i), i1 = Math.min(i0 + 1, arr.length - 1); return arr[i0] + (arr[i1] - arr[i0]) * (i - i0); };
        const c0 = dg.t * dg.speed, c1 = Math.min(dg.t + dt, dg.dur) * dg.speed;
        const sm = (ct) => { const u = Math.min(ct / (dg.dur * dg.speed), 1); return u * u * (3 - 2 * u); };
        const lx = ((at(dg.root.x, c1) - at(dg.root.x, c0)) * dg.sx + (sm(c1) - sm(c0)) * dg.ease) / dt, lz = (at(dg.root.z, c1) - at(dg.root.z, c0)) * dg.sz / dt;
        const c = Math.cos(dg.yaw), sn = Math.sin(dg.yaw);
        this.knock.x = lx * c + lz * sn; this.knock.z = -lx * sn + lz * c;
      }
      if (dg.t >= dg.dur) { this.dodge = null; this.knock.set(0, 0, 0); this.dodgeCool = DODGE_COOL; }
    }
    const a = this.attack;
    if (a) {
      a.t += dt;
      const spec = ATTACKS[a.kind], f = a.t / a.dur;
      // Passo à frente no começo do golpe: o personagem se projeta no alvo (os clipes só esticam ~0,6 m).
      // (no golpe duplo, avança de novo antes da segunda estocada)
      if (f < 0.38 || (spec.windows.length > 1 && f > spec.windows[1][0] - 0.2 && f < spec.windows[1][0])) {
        const near = this.nearestEnemy(2.8);
        if (near) {
          const dx = near.pos.x - this.pos.x, dz = near.pos.z - this.pos.z, d = Math.hypot(dx, dz);
          if (d > spec.close) { const k = Math.min(2.6 * dt, d - spec.close) / d; this.pos.x += dx * k; this.pos.z += dz * k; }
        }
      }
      if (spec.throw && !a.released && f >= spec.release && this.weapon?.type === 'trident') {
        // solta a lança: sai da mão na direção da mira (alvo travado ou para onde o corpo olha)
        a.released = true;
        this.weapon.holder.updateWorldMatrix(true, false);
        const from = this.weapon.holder.getWorldPosition(new THREE.Vector3());
        const t = a.aim;
        const to = t ? new THREE.Vector3(t.pos.x, t.pos.y + 1.15, t.pos.z) : from.clone().add(new THREE.Vector3(Math.sin(this.yaw), 0.08, Math.cos(this.yaw)));
        const dist = Math.hypot(to.x - from.x, to.z - from.z);
        const dir = to.clone().sub(from).normalize();
        dir.y += Math.min(0.25, dist * 0.012); // compensa um pouco a queda
        this.unequip(false);
        this.onThrow?.(this, from, dir.normalize());
      }
      spec.windows.forEach(([w0, w1], wi) => {
        if (a.landed[wi] || f < w0 || f > w1) return;
        if (spec.weapon && !this.weapon) return; // a arma saiu da mão no meio do golpe (trocou, largou, arremessou): não acerta
        this.root.updateMatrixWorld(true);
        // pontos que machucam: a arma (se for ataque de arma) ou os ossos (mão, antebraço, pé)
        const pts = spec.weapon ? this.weaponPoints() : (spec.bones ?? []).map((bn) => { const bo = this.bones[bn]; return bo ? bo.getWorldPosition(new THREE.Vector3()) : null; }).filter(Boolean);
        const prevPts = a.prev?.[wi];
        a.prev ??= [];
        a.prev[wi] = pts.map((p) => p.clone());
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        for (let k = 0; k < pts.length; k++) {
          for (const t of this.fighters) {
            if (t === this || !t.alive || t.fin) continue;
            // o alvo precisa estar à frente de quem bate (nada de acertar quem está ao lado/atrás)
            const tx = t.pos.x - this.pos.x, tz = t.pos.z - this.pos.z, td = Math.hypot(tx, tz) || 1;
            if ((tx * fx + tz * fz) / td < 0.35) continue;
            const pt = t.sweepHit(prevPts?.[k], pts[k], spec.hitR ?? 0.07);
            if (!pt) continue;
            a.landed[wi] = true;
            const head = spec.head ?? (pt.y - t.pos.y > 1.4);
            t.receiveHit(this, spec.dmg * this.dmgMul * (wi > 0 ? 0.85 : 1), { weapon: a.kind, head, point: pt, strength: spec.strength, push: spec.push ?? 0 });
            return;
          }
        }
      });
      if (a.t >= a.dur) { this.attack = null; this.attackCool = spec.cooldown; }
    }
    if (this.attackCool > 0) this.attackCool -= dt;
    // Guarda: sobe e desce aos poucos; só com o corpo livre.
    const canGuard = this.guardWant && this.onGround && !this.busy && this.stun <= 0 && this.alive && !this.swimming && this.guardBreak <= 0 && !this.frozen;
    this.guardW += ((canGuard ? 1 : 0) - this.guardW) * (1 - Math.exp(-12 * dt));
    if (this.guardBreak > 0) this.guardBreak -= dt;
    const r = this.react;
    if (r) { r.t += dt; if (r.t >= r.dur) this.react = null; }
    this.stepRootMotion(dt);
  }

  /** Começa a reaplicar ao corpo o deslocamento do quadril de um clipe (cambalear/cair sem os pés deslizarem). */
  startRootMotion(name, speed, yaw) {
    const root = this.actions?.[name]?.getClip().root;
    this.rootMo = root ? { name, root, speed, yaw, t: 0, px: 0, pz: 0 } : null;
  }

  stepRootMotion(dt) {
    const m = this.rootMo;
    if (!m) return;
    if ((this.react?.name ?? (this.dying ? this.dyingClip : null)) !== m.name) { this.rootMo = null; return; } // reação cortada
    m.t += dt;
    const R = m.root, n = R.length / 2 - 1, f = Math.min(n, m.t * m.speed * 30), i = Math.min(n - 1, f | 0), u = f - i;
    const x = R[i * 2] + (R[i * 2 + 2] - R[i * 2]) * u, z = R[i * 2 + 1] + (R[i * 2 + 3] - R[i * 2 + 1]) * u;
    const s = (this._cmScale ??= this.bones?.Hips?.parent?.getWorldScale(new THREE.Vector3()).y ?? 0.01);
    const lx = (x - m.px) * s, lz = (z - m.pz) * s; m.px = x; m.pz = z;
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw); // segue o corpo (que pode estar girando)
    const ox = this.pos.x, oz = this.pos.z;
    this.pos.x += lx * c + lz * sn; this.pos.z += -lx * sn + lz * c;
    if (this.groundAt(this.pos.x, this.pos.z) - this.pos.y > 0.75) { this.pos.x = ox; this.pos.z = oz; } // degrau alto: para
    this.collisions.resolve(this.pos, PLAYER.radius);
    const lim = ARENA.radius - PLAYER.radius, d = Math.hypot(this.pos.x, this.pos.z); // campo de força
    if (d > lim) { this.pos.x *= lim / d; this.pos.z *= lim / d; }
    if (f >= n) this.rootMo = null;
  }

  /** Levou um golpe: bloqueio, dano, empurrão, reação coerente com o golpe, e queda em combo/golpe forte. */
  receiveHit(attacker, dmg, info = {}) {
    if (!this.alive || this.fin) return;
    if (this.dodging) { this.combat?.dodge?.(this); return; } // esquivou: o golpe passa
    this.dodge = null;
    const { weapon = 'punch', head = false, point = null, strength = 1, push = 0 } = info;
    const dx = attacker.pos.x - this.pos.x, dz = attacker.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1;
    const heavy = strength > 1.2;
    // Bloqueio: guarda erguida e golpe vindo de frente.
    const front = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) / d > 0.3;
    if (this.guardW > 0.6 && front && this.stun <= 0) {
      this.hurt(dmg * (heavy ? 0.5 : 0.2), 'combat', attacker, weapon);
      this.knock.x -= (dx / d) * ((heavy ? 3.2 : 1.6) + push * 0.4); this.knock.z -= (dz / d) * ((heavy ? 3.2 : 1.6) + push * 0.4);
      this.combat?.hit({ point, strength, victim: this, attacker, blocked: true });
      if (heavy && weapon !== 'kick' && this.alive) { // golpe forte quebra a guarda
        this.guardBreak = 1.6; this.guardW = 0;
        this.turnTo = Math.atan2(dx, dz);
        const bh = STYLES[this.weapon?.type]?.blockHit;
        this.react = this.startOneShot(bh && this.actions?.[bh] ? bh : 'hitBody', 1.15) ?? null;
      }
      return;
    }
    this.hurt(dmg, 'combat', attacker, weapon);
    this.combat?.hit({ point, strength, victim: this, attacker, blocked: false, head });
    if (!this.alive || this.stun > 0) return;
    if (this.attack) this.attackCool = 0.35; // golpe cortado por uma pancada: espera curta
    this.attack = null;
    this.guardW = 0;
    // Golpe pesado vindo do lado: cambaleia para longe de quem bateu (Hit On Side, com o deslocamento do clipe).
    const lat = (Math.cos(this.yaw) * dx - Math.sin(this.yaw) * dz) / d;
    const side = heavy && Math.abs(lat) > 0.55 && this.actions?.sideHit && this.lastReact !== 'sideHit';
    if (side) this.turnTo = Math.atan2(-dx, -dz); // o clipe cambaleia para a frente: vira (rápido, sem estalo) de costas para o golpe
    else {
      this.turnTo = Math.atan2(dx, dz); // as reações do Mixamo são de quem apanha de frente: gira aos poucos
      // empurrão menor que antes (3×): o clipe já mostra o tranco e os pés deslizavam ~1 m
      const k = 2 * strength + push; this.knock.x -= (dx / d) * k; this.knock.z -= (dz / d) * k;
    }
    // Combo ou golpe forte com pouca vida: cai (fica no chão um instante) em vez de só reagir.
    const now = performance.now() / 1000;
    this.hitLog = (this.hitLog ?? []).filter((t) => now - t < 2.6); this.hitLog.push(now);
    if (this.hitLog.length >= 3 || (heavy && weapon !== 'kick' && (this.health <= 35 || Math.random() < 0.15))) {
      this.hitLog.length = 0;
      this.stun = 1.25; this.stunAge = 0; this.limp = true; this.react = null;
      this.knock.x -= (dx / d) * 2.5; this.knock.z -= (dz / d) * 2.5;
      return;
    }
    // Reação: sorteia entre as que combinam com o golpe e a altura (sem repetir a última).
    // Golpe pesado: reação forte (cabeça → bigHead, corpo → ribHit) na maior parte das vezes.
    const heavyR = side ? 'sideHit' : heavy && Math.random() < 0.7 ? HEAVY_REACT[head ? 'head' : 'body'] : null;
    // (sideHit cambaleia ~3,7 m: só quando o golpe pesado vem mesmo do lado)
    const pool = heavyR && this.actions?.[heavyR] ? [heavyR] : (REACTS[weapon] ?? REACTS.punch)[head ? 'head' : 'body'].filter((n) => n !== 'sideHit');
    const opts = pool.filter((n) => this.actions?.[n] && n !== this.lastReact);
    const list = opts.length ? opts : pool.filter((n) => this.actions?.[n]);
    const name = list[Math.floor(Math.random() * list.length)] ?? 'hitBody';
    this.lastReact = name;
    const sp = REACT_SPEED[name] ?? 1.1;
    this.react = this.startOneShot(name, sp) ?? null;
    if (this.react) { this.forceSnap = 0.06; this.startRootMotion(name, sp, this.yaw); } // impacto já no 1º quadro: troca rápida de pose
  }

  spawn(x, z, yaw = this.yaw) {
    this.dying = false; this.dyingClip = null; this.rootMo = null; this.dodge = null; this.dodgeWant = 0;
    this.pos.set(x, this.terrain.heightAt(x, z) + 0.27, z);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    this.stun = 0; this.lie = 0; this.health = 100; this.deadT = 0;
    this.attack = null; this.react = null; this.limp = false; this.lieSign = 1;
    this.stamina = 100; this.knock.set(0, 0, 0);
    this.fin = null; this.crouch = false; this.guardW = 0; this.turnTo = null; this.look = null;
    // nasce já na pose de pé: nada de misturar com a pose de morte do quadro anterior
    this.forceSnap = 0; this.snap = null; this.blend = 1; this.lastMode = null;
    if (this.root) this.root.position.copy(this.pos);
    if (this.w && this.actions) { // pesos: só o parado (da arma, se tiver), sem resto da pose anterior
      const ST = STYLES[this.weapon?.type], idle = ST && this.actions[ST.idle] ? ST.idle : 'idle';
      for (const n in this.w) { this.w[n] = n === idle ? 1 : 0; this.actions[n].setEffectiveWeight(this.w[n]); if (n === idle) this.actions[n].play(); }
    }
    this.hud.setHealth(1); this.hud.dead?.(false);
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
    if (this.fin) { this.stepFinisher(dt); return; }
    if (this.deadT > 0) { this.deadT -= dt; if (this.deadT <= 0) this.respawn(); }
    const t = this.terrain;
    const stunned = this.stun > 0;
    if (stunned) { this.stun -= dt; this.stunAge += dt; }
    if (this.stun <= 0 && this.deadT <= 0) this.limp = false;

    // --- Intenção de movimento (relativa à câmera) ---
    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iz = (input.back ? 1 : 0) - (input.fwd ? 1 : 0);
    let wantX = 0, wantZ = 0, moving = false;
    if (input.dir && !stunned && !this.frozen && this.deadT <= 0 && !this.busy && (input.dir.x || input.dir.z)) {
      const l = Math.hypot(input.dir.x, input.dir.z);
      wantX = input.dir.x / l; wantZ = input.dir.z / l; moving = true;
    } else if (!input.dir && !stunned && !this.frozen && this.deadT <= 0 && !this.busy && (ix || iz)) {
      const l = Math.hypot(ix, iz);
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      // câmera olha para -Z quando camYaw = 0
      wantX = (ix * cos + iz * sin) / l;
      wantZ = (-ix * sin + iz * cos) / l;
      moving = true;
    }
    this.guardWant = !!input.guard;
    // levanta sozinho: guarda, correr, pular, nadar, apanhar/cair
    if (this.crouch && (this.guardWant || input.sprint || input.jump || this.swimming || stunned || !this.alive || this.react)) { this.crouch = false; input = { ...input, jump: false }; }
    const ground = this.groundAt(this.pos.x, this.pos.z);
    const depth = WORLD.waterLevel - ground;
    this.swimming = depth > 0.9 && this.pos.y <= WORLD.waterLevel + 0.1;

    if (this.dodgeCool > 0) this.dodgeCool -= dt;
    if (input.dodge) { this.dodgeWant = 0.25; input = { ...input, dodge: false }; }
    if (this.dodgeWant > 0) {
      this.dodgeWant -= dt;
      const fwd = moving ? wantX * Math.sin(this.yaw) + wantZ * Math.cos(this.yaw) : -1;
      const lat = moving ? wantX * Math.cos(this.yaw) - wantZ * Math.sin(this.yaw) : 0; // + = eixo x local do modelo
      if (this.startDodge(!moving || fwd < -0.3 ? 'back' : fwd > 0.5 ? 'in' : 'duck', Math.sign(lat))) this.dodgeWant = 0;
    }
    const wantsSprint = input.sprint && this.guardW < 0.3 && moving && this.stamina > 3 && !this.swimming;
    if (wantsSprint) { this.stamina = Math.max(0, this.stamina - 13 * dt); this.staminaT = 0.8; }
    else if ((this.staminaT -= dt) <= 0) this.stamina = Math.min(100, this.stamina + (moving ? 14 : 26) * dt);
    if (this.tiredT > 0) this.tiredT -= dt;
    if (!this.isBot) this.hud.setStamina?.(this.stamina / 100, this.tiredT > 0);
    let speed = PLAYER.walkSpeed * (wantsSprint ? PLAYER.sprintMultiplier : 1) * (1 - 0.5 * this.guardW) * (this.crouch ? 0.45 : 1);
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
      if (input.jump && this.onGround && !stunned && !this.frozen && !this.busy && this.deadT <= 0) {
        this.vel.y = PLAYER.jumpSpeed; this.onGround = false;
        this.jumpT = 0; const j = this.actions?.jumpUp; if (j) { j.reset(); j.play(); } // impulso do pulo (clipe)
      }
      this.vel.y += PLAYER.gravity * dt;
      this.pos.y += this.vel.y * dt;
    }

    // --- Deslocamento horizontal com colisão e paredões ---
    const nx = this.pos.x + (this.vel.x + this.knock.x) * dt, nz = this.pos.z + (this.vel.z + this.knock.z) * dt;
    this.knock.multiplyScalar(Math.exp(-(this.onGround ? 4.5 : 0.8) * dt));
    const stepOk = (x, z) => !(this.onGround && this.groundAt(x, z) - this.pos.y > 0.75 && !stunned);
    let mx = this.pos.x, mz = this.pos.z;
    if (stepOk(nx, mz)) mx = nx; else this.vel.x = 0;
    if (stepOk(mx, nz)) mz = nz; else this.vel.z = 0;
    this.pos.x = mx; this.pos.z = mz;
    this.collisions.resolve(this.pos, PLAYER.radius);

    // --- Chão ---
    const g2 = this.groundAt(this.pos.x, this.pos.z);
    if (!this.swimming) {
      if (this.pos.y <= g2) {
        // Caiu de alto: aterrissagem pesada (parado) ou rolamento (vindo rápido). Pulo comum não conta.
        if (!this.onGround && this.vel.y < -(PLAYER.jumpSpeed + 3.5) && !stunned && this.alive && !this.busy) {
          const fast = Math.hypot(this.vel.x, this.vel.z) > PLAYER.walkSpeed * 1.2;
          this.react = this.startOneShot(fast && this.actions?.fallRoll ? 'fallRoll' : 'hardLand', fast ? 1.15 : 1.2) ?? null;
          if (this.react) this.forceSnap = 0.12;
        }
        this.pos.y = g2; this.vel.y = 0; this.onGround = true;
      } else if (this.onGround && this.pos.y - g2 < 0.5 && this.vel.y <= 0) {
        this.pos.y = g2; // desce ladeira colado ao chão
      } else this.onGround = false;
    }
    this.airT = this.onGround || this.swimming ? 0 : (this.airT ?? 0) + dt;
    if (this.onGround) this.jumpT = 9;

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
    if (!this.isBot && this.onGround && !stunned && this.speedNow > 0.6) {
      this.stepDist += this.speedNow * dt;
      const every = this.speedNow > 3.6 ? 1.9 : 1.3;
      if (this.stepDist > every) { this.stepDist = 0; this.audio?.step?.(this.pos.y < WORLD.waterLevel + 0.35 ? 'water' : 'dirt', this.speedNow > 3.6); }
    } else if (this.swimming && !this.isBot && this.speedNow > 0.5) {
      this.stepDist += this.speedNow * dt; if (this.stepDist > 1.6) { this.stepDist = 0; this.audio?.step?.('water', false); }
    }
    // Com o machado e um inimigo perto (sem correr): fica de frente para ele e anda de lado/para trás.
    // Sem arma, o mesmo vale enquanto segura a guarda (Q).
    const foe = moving && !wantsSprint && ((STYLES[this.weapon?.type] && this.actions?.[STYLES[this.weapon.type].walkL]) || (this.guardWant && !this.weapon && this.actions?.strafeL)) ? this.nearestEnemy(4.5) : null;
    if (foe) { this.yaw = lerpAngle(this.yaw, Math.atan2(foe.pos.x - this.pos.x, foe.pos.z - this.pos.z), 1 - Math.exp(-10 * dt)); this.turnTo = null; }
    else if (moving && this.crouch) {
      // agachado anda de lado (clipes de esgueirar): o corpo fica a 90° da direção, do lado mais perto do atual
      const m = Math.atan2(wantX, wantZ), a1 = m + Math.PI / 2, a2 = m - Math.PI / 2;
      const d = (a) => Math.abs(((a - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
      this.yaw = lerpAngle(this.yaw, d(a1) <= d(a2) ? a1 : a2, 1 - Math.exp(-10 * dt)); this.turnTo = null;
    } else if (moving) { this.yaw = lerpAngle(this.yaw, Math.atan2(wantX, wantZ), 1 - Math.exp(-14 * dt)); this.turnTo = null; }
    else if (this.turnTo !== null) {
      this.yaw = lerpAngle(this.yaw, this.turnTo, 1 - Math.exp(-11 * dt));
      if (Math.abs(((this.turnTo - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) < 0.02) this.turnTo = null;
    }
    this.updateCombat(dt);
    this.animate(dt, moving, stunned);

    this.root.position.copy(this.pos);
  }

  shockPlayer(inward) {
    this.barrier.shock(this.pos.x, this.pos.y, this.pos.z, this.isBot);
    this.vel.set(inward.x * ARENA.knockbackSpeed, ARENA.knockbackLift, inward.z * ARENA.knockbackSpeed);
    this.onGround = false;
    this.pos.y += 0.05;
    this.stun = ARENA.stunTime;
    this.stunAge = 0;
    this.attack = null; this.react = null; this.limp = false;
    this.swimming = false;
    this.facingOut = Math.atan2(-inward.x, -inward.z); // olhando para o campo
    this.yaw = this.facingOut;
    this.hurt(ARENA.shockDamage);
    this.lieDir = 1;
  }

  hurt(n, cause = 'shock', attacker = null, weapon = null) {
    if (n <= 0) return;
    this.health = Math.max(0, this.health - n);
    this.hud.setHealth(this.health / 100);
    if (this.health <= 0 && this.deadT <= 0) {
      this.deadT = 4.2;
      this.stun = Math.max(this.stun, 4.2);
      this.stunAge = 0;
      this.limp = cause === 'combat';
      this.attack = null; this.react = null; this.guardW = 0;
      // Cai para trás se o golpe veio de frente; para a frente se veio de trás; sai deslizando com o impulso.
      this.lieSign = 1;
      if (attacker) {
        const dx = attacker.pos.x - this.pos.x, dz = attacker.pos.z - this.pos.z;
        this.lieSign = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) >= 0 ? 1 : -1;
      }
      // Morte por lança com o clipe de queda: vira de frente para quem matou e cai para trás, para longe dele.
      // (só para morte por lança: o clipe é de quem leva uma lançada; finalização e outros golpes caem como antes)
      if (cause === 'combat' && (ATTACKS[weapon]?.weapon ?? weapon) === 'trident' && !this.fin && this.actions?.death && !this.swimming) {
        this.dying = true; this.react = null; this.fin = null;
        if (attacker) this.yaw = Math.atan2(attacker.pos.x - this.pos.x, attacker.pos.z - this.pos.z);
        this.turnTo = null;
        const a = this.actions.death; a.reset(); a.timeScale = 1; a.play();
        this.forceSnap = 0.15; this.dyingClip = 'death';
      } else if (cause === 'combat' && attacker && this.lieSign < 0 && !this.fin && this.actions?.fallFlat && !this.swimming) {
        // golpe mortal pelas costas: cai de cara no chão (Mixamo Fall Flat), para a frente, longe de quem bateu
        this.dying = true; this.react = null; this.dodge = null; this.turnTo = null;
        // velocidade 1: queda pesada; o corpo vai para a frente com o quadril do clipe (~3 m) e fica no chão (clamp)
        if (attacker) this.yaw = Math.atan2(this.pos.x - attacker.pos.x, this.pos.z - attacker.pos.z);
        const a = this.actions.fallFlat; a.reset(); a.timeScale = 1; a.play();
        this.forceSnap = 0.08; this.dyingClip = 'fallFlat'; this.knock.set(0, 0, 0);
        this.startRootMotion('fallFlat', 1, this.yaw);
      }
      const w = this.dropWeapon?.();
      this.audio?.cannon?.(); // tiro de canhão: um tributo morreu
      this.combat?.death?.(this);
      this.hud.message(this.isBot ? 'UM TRIBUTO CAIU' : 'VOCÊ MORREU');
      this.hud.dead?.(true);
    }
  }

  /** Larga a arma no chão onde está (vira pickup). */
  dropWeapon() {
    const type = this.unequip(true);
    if (type && this.pickups) this.pickups.spawn(type, this.pos.x + (Math.random() - 0.5), this.pos.z + (Math.random() - 0.5));
    return type;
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
    const targetLie = stunned && !this.dying ? 1 : 0; // morte em combate: quem deita é o clipe
    this.lie += (targetLie - this.lie) * (1 - Math.exp(-(stunned ? 14 : 7) * dt));
    this.swimLean += ((this.swimming ? 1 : 0) - this.swimLean) * (1 - Math.exp(-8 * dt));
    this.runLean += ((this.mixer && this.lie < 0.05 && this.onGround ? (this.speedNow > 3.6 ? 0.14 : this.speedNow > 1.5 ? 0.05 : 0) : 0) - this.runLean) * (1 - Math.exp(-6 * dt));
    this.pivot.rotation.x = -this.lie * 1.35 * this.lieSign + this.swimLean * 1.15 + this.runLean;
    this.model.position.y = this.lie * 0.0;
    this.pivot.position.y = this.lie * 0.45 + this.swimLean * 0.2;

    this.blendPose(dt, this.poseStep(dt));
  }

  /** Mistura a pose nova com a do quadro anterior quando o modo muda (clipes ⇄ procedural): sem "pulos". */
  blendPose(dt, mode) {
    const B = this.bones;
    if ((this.lastMode && mode !== this.lastMode) || this.forceSnap) {
      this.blend = 0;
      this.blendDur = this.forceSnap || 0.22;
      const keepX = this.forceSnap && this.hipsRestPos;
      this.forceSnap = 0;
      this.snap = { q: {}, hips: this.hipsLast?.clone() };
      if (keepX && this.snap.hips) { this.snap.hips.x = this.hipsRestPos.x; this.snap.hips.z = this.hipsRestPos.z; } // o corpo já foi movido: só a pose levanta
      for (const n in this.last) this.snap.q[n] = this.last[n].clone();
    }
    this.lastMode = mode;
    if (this.snap && this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / (this.blendDur || 0.22));
      const k = this.blend * this.blend * (3 - 2 * this.blend);
      for (const n in B) { const cur = B[n].quaternion.clone(); B[n].quaternion.copy(this.snap.q[n]).slerp(cur, k); }
      if (this.snap.hips && B.Hips) B.Hips.position.lerpVectors(this.snap.hips, B.Hips.position.clone(), k);
    }
    for (const n in B) this.last[n].copy(B[n].quaternion);
    if (B.Hips) (this.hipsLast ??= new THREE.Vector3()).copy(B.Hips.position);
  }

  /** Em pé e parado de vez em quando olha em volta. */
  updateLook(dt, spd, busy) {
    const act = this.actions;
    if (this.look) {
      this.look.t += dt;
      if (spd > 0.3 || busy || this.stun > 0) { this.look = null; this.idleT = 0; this.nextLook = 3 + Math.random() * 4; }
      else if (this.look.t >= this.look.dur) { this.look = null; this.idleT = 0; this.nextLook = 4 + Math.random() * 6; }
      return;
    }
    if (spd < 0.2 && !busy && this.stun <= 0 && this.alive) {
      this.idleT += dt;
      if (this.idleT > this.nextLook) {
        const name = LOOKS[(Math.random() * LOOKS.length) | 0];
        if (!act[name]) return;
        act[name].reset(); act[name].timeScale = 1; act[name].play();
        this.look = { name, t: 0, dur: act[name].getClip().duration };
      }
    } else this.idleT = 0;
  }

  /** Pesos dos clipes: parado, andar/correr (mistura pela velocidade), olhar em volta, golpes e reações. */
  updateClips(dt, spd) {
    const W = this.actions, w = this.w;
    const one = this.dying ? (this.dyingClip ?? 'death') : this.fin?.name ?? this.dodge?.name ?? this.attack?.name ?? this.react?.name ?? null;
    this.updateLook(dt, spd, !!one);
    const tgt = {};
    const ST = STYLES[this.weapon?.type], armed = !!(ST && W[ST.idle]);
    const inAir = !this.onGround;
    if (inAir && (this.jumpT ?? 9) < 9) this.jumpT = Math.min(8.9, this.jumpT + dt);
    if (one) tgt[one] = 1;
    else if (inAir) {
      // No ar: impulso do pulo (só logo depois de pular) e depois a pose de queda.
      if (this.jumpT < 0.22 && W.jumpUp) tgt.jumpUp = 1; else tgt.fallIdle = 1;
    } else if (this.crouch) {
      const m = clamp((spd - 0.1) / 0.5, 0, 1);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), vl = Math.hypot(this.vel.x, this.vel.z) || 1;
      const left = (this.vel.x * fz - this.vel.z * fx) / vl;
      tgt.sneakL = m * Math.max(0, left); tgt.sneakR = m * Math.max(0, -left);
      tgt[armed && W[ST.crouch] ? ST.crouch : 'crouchIdle'] = 1 - m * Math.abs(left);
    } else {
      const m = clamp((spd - 0.15) / 0.7, 0, 1); // 0 = parado … 1 = andando
      const r = clamp((spd - PLAYER.walkSpeed * 1.1) / (PLAYER.walkSpeed * PLAYER.sprintMultiplier * 0.85 - PLAYER.walkSpeed * 1.1), 0, 1);
      if (armed) {
        // Com arma: andar em guarda nas 4 direções, pela direção do movimento em relação ao corpo.
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        const vl = Math.hypot(this.vel.x, this.vel.z) || 1;
        const fwd = (this.vel.x * fx + this.vel.z * fz) / vl, left = (this.vel.x * fz - this.vel.z * fx) / vl;
        const wf = Math.max(0, fwd), wb = Math.max(0, -fwd), wl = Math.max(0, left), wr = Math.max(0, -left), sum = wf + wb + wl + wr || 1;
        tgt[ST.walk] = m * (1 - r) * wf / sum; tgt[ST.run] = m * r * wf / sum;
        tgt[ST.walkB] = m * (1 - r) * wb / sum; tgt[ST.runB] = (tgt[ST.runB] ?? 0) + m * r * wb / sum;
        tgt[ST.walkL] = m * wl / sum; tgt[ST.walkR] = m * wr / sum;
        tgt[ST.idle] = 1 - m;
      } else {
        // Sem arma: de lado (strafe) quando o corpo não olha para onde anda (guarda com inimigo perto).
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        const vl = Math.hypot(this.vel.x, this.vel.z) || 1;
        const fwd = (this.vel.x * fx + this.vel.z * fz) / vl, left = (this.vel.x * fz - this.vel.z * fx) / vl;
        const wf = Math.max(0, fwd), wb = Math.max(0, -fwd), wl = Math.max(0, left), wr = Math.max(0, -left), sum = wf + wb + wl + wr || 1;
        const side = W.strafeL ? 1 : 0;
        tgt.walk = m * (1 - r) * (side ? wf / sum : 1); tgt.run = m * r * (side ? wf / sum : 1);
        if (side) {
          tgt.strafeL = m * (1 - r) * wl / sum; tgt.strafeR = m * (1 - r) * wr / sum;
          tgt.strafeRunL = m * r * wl / sum; tgt.strafeRunR = m * r * wr / sum;
          if (W.axWalkB) tgt.axWalkB = m * wb / sum; // de costas: as pernas do andar para trás (os braços ficam na guarda)
        }
      }
      const still = armed ? 0 : 1 - m;
      if (armed) { /* parado com arma: o parado da arma (sem olhar em volta) */ }
      else if (this.look) {
        const fadeOut = this.look.t > this.look.dur - 0.7;
        tgt[this.look.name] = fadeOut ? 0 : still;
        tgt.idle = fadeOut ? still : 0;
      } else tgt.idle = still;
    }
    // Guarda: a camada de cima (braços) domina o andar/parado quanto mais erguida estiver a guarda.
    const blk = armed && W[ST.block] ? ST.block : 'block';
    if (W[blk]) tgt[blk] = one ? 0 : this.guardW * 8;
    if (armed && ST.hold && W[ST.hold]) tgt[ST.hold] = one ? 0 : 8; // braços segurando a arma por cima do andar
    const k = 1 - Math.exp(-dt * (one ? 13 : 8));
    for (const n in W) { w[n] += ((tgt[n] ?? 0) - w[n]) * k; W[n].setEffectiveWeight(w[n]); }
    W.walk.timeScale = clamp(spd / WALK_NATURAL, 0.5, 2.2);
    W.run.timeScale = clamp(spd / RUN_NATURAL, 0.6, 1.8);
    for (const [n, v] of [['sneakL', 1.05], ['sneakR', 1.0], ['strafeL', 1.6], ['strafeR', 1.64], ['strafeRunL', 4.13], ['strafeRunR', 4.28]]) if (W[n]) W[n].timeScale = clamp(spd / v, 0.5, 2);
    if (!armed && W.axWalkB) W.axWalkB.timeScale = clamp(spd / 0.93, 0.5, 2.4);
    if (armed) { // velocidades em que os clipes do pacote foram gravados (m/s)
      for (const k of ['walk', 'walkB', 'walkL', 'walkR']) if (W[ST[k]]) W[ST[k]].timeScale = clamp(spd / ST.v[k], 0.5, 2.4);
      for (const k of ['run', 'runB']) if (W[ST[k]]) W[ST[k]].timeScale = clamp(spd / ST.v[k], 0.6, 2.8);
    }
    this.mixer.update(dt);
  }

  /** A cabeça acompanha o inimigo mais perto (até ~60° para cada lado), por cima do clipe. */
  applyHeadLook(dt) {
    const B = this.bones;
    if (!B.Head) return;
    let target = null, bd = 9;
    for (const f of this.fighters) { if (f === this || !f.alive) continue; const d = Math.hypot(f.pos.x - this.pos.x, f.pos.z - this.pos.z); if (d < bd) { bd = d; target = f; } }
    let want = 0, yaw = 0;
    if (target && !this.look && !this.fin) {
      const dx = target.pos.x - this.pos.x, dz = target.pos.z - this.pos.z;
      const diff = ((Math.atan2(dx, dz) - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      if (Math.abs(diff) < 1.9) { want = 1; yaw = clamp(diff, -1.0, 1.0); }
    }
    this.headW += (want - this.headW) * (1 - Math.exp(-6 * dt));
    this.headYaw = (this.headYaw ?? 0) + (yaw - (this.headYaw ?? 0)) * (1 - Math.exp(-9 * dt));
    if (this.headW < 0.02) return;
    this.pivot.updateMatrixWorld(true);
    for (const [n, k] of [['Neck', 0.45], ['Head', 0.55]]) {
      const b = B[n]; if (!b) continue;
      const keep = b.quaternion.clone();
      this.pose(n, 0, 0, this.headYaw * k * 1.15);
      const g = b.quaternion.clone();
      b.quaternion.copy(keep).slerp(g, this.headW * 0.85);
    }
  }

  /** Guarda: antebraços erguidos na frente do rosto, misturados por cima do clipe conforme `guardW`. */
  applyGuard() {
    const B = this.bones, w = this.guardW;
    const set = (n, pitch, roll) => {
      if (!B[n]) return;
      const keep = B[n].quaternion.clone();
      this.pose(n, pitch, roll);
      const g = B[n].quaternion.clone();
      B[n].quaternion.copy(keep).slerp(g, w);
    };
    this.pivot.updateMatrixWorld(true);
    set('LeftArm', -0.7, -1.38); set('LeftForeArm', -2.3, 0);
    set('RightArm', -0.7, 1.38); set('RightForeArm', -2.3, 0);
  }

  /** Calcula a pose do quadro. Devolve 'clip' (animações do Mixamo) ou 'proc' (feita por código). */
  poseStep(dt) {
    const B = this.bones;
    const spd = this.speedNow;
    // no ar com clipes: depois de pular, ou caindo há um instante (lombadas pequenas não contam)
    const airClip = !this.onGround && !this.swimming && this.actions?.fallIdle && !this.busy && ((this.jumpT ?? 9) < 9 || this.airT > 0.15);
    if (this.mixer && (this.dying || (this.lie < 0.05 && (this.onGround || airClip) && !this.swimming))) { this.updateClips(dt, spd); if (this.guardW > 0.02 && !this.actions?.block) this.applyGuard(); this.applyHeadLook(dt); this.applyWeaponSwing(dt); return 'clip'; }
    if (this.mixer) { // no ar, nadando ou caído: pose procedural; os clipes voltam do parado
      for (const n in this.w) { this.w[n] = n === 'idle' ? 1 : 0; this.actions[n].setEffectiveWeight(this.w[n]); }
      this.look = null; this.idleT = 0;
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
      const tt = performance.now() / 1000, shake = this.limp ? 0.04 : (this.stunAge < 0.9 ? 1 : 0.25);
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
      return 'proc';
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
    return 'proc';
  }
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}
