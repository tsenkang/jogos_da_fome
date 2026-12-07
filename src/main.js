import * as THREE from 'three';
import { WORLD, REFERENCE_MAP, RENDER, PLAYER } from './config/worldConfig.js';
import { ARENA } from './config/arena.js';
import { BIOMES } from './config/biomes.js';
import { WorldGenerator } from './world/WorldGenerator.js';
import { Terrain } from './world/Terrain.js';
import { CollisionWorld } from './world/CollisionWorld.js';
import { Vegetation } from './world/Vegetation.js';
import { Water } from './agua/world/Water.js';
import { Environment } from './world/Environment.js';
import { Barrier } from './systems/Barrier.js';
import { AudioFx } from './systems/AudioFx.js';
import { Player, STYLES } from './systems/Player.js';
import { Hud } from './ui/Hud.js';
import { Bot } from './systems/Bot.js';
import { CombatFx } from './systems/CombatFx.js';
import { loadWeaponModels, WeaponPickups, WEAPONS, SpearThrows } from './systems/Weapons.js';
import { Bridges } from './world/Bridges.js';
import { loadTreeModels, loadGrassModels } from './world/TreeModels.js';
import { Grass } from './world/Grass.js';
import { buildCornucopia, CORNUCOPIA } from './world/Cornucopia.js';
import { PHOTO_TEXTURES } from './config/photoAssets.js';
import { FlatGround, loadArenaMap, GEONOSIS } from './world/ArenaMap.js';
import { Quality } from './systems/Quality.js';

// Mapa: 'arena' (Geonosis Arena, padrão) ou 'ilha' (a ilha gerada com floresta e lago): ?mapa=ilha
const MAP = new URLSearchParams(location.search).get('mapa') === 'ilha' ? 'ilha' : 'arena';

const hud = new Hud();
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, RENDER.far);
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
let quality = null; // modos de qualidade gráfica (criados depois do ambiente)
addEventListener('resize', resize); resize();

const audio = new AudioFx();
const env = new Environment(scene, renderer);
quality = new Quality({ renderer, scene, camera, env, hud });

let terrain, water, vegetation, grass, bridges = null, generator = null, waterEnv = null;
const collisions = new CollisionWorld(24);
const noop = { update() {} };
if (MAP === 'arena') {
  hud.setProgress(0.05, 'Carregando a arena…');
  terrain = new FlatGround();
  scene.add(await loadArenaMap((p) => hud.setProgress(0.05 + p * 0.75)));
  ARENA.radius = GEONOSIS.radius; // campo de força na borda do chão da arena
  ARENA.knockbackSpeed = 16; ARENA.knockbackLift = 7; ARENA.humDistance = 10; // arena pequena: arremesso mais curto
  water = noop; vegetation = noop; grass = noop;
} else {
  hud.setProgress(0.02, 'Gerando o terreno…');
  generator = new WorldGenerator(null);
  // Chão plano no centro da ilha, para a Cornucópia e o círculo dos tributos.
  const GROUND_Y = 3.6;
  generator.addFlatZone({ x: 0, z: 0, radius: 31, blend: 5, height: GROUND_Y });
  terrain = new Terrain(generator);
  await terrain.generate((p) => hud.setProgress(0.02 + p * 0.5));
  const loadTex = (url, srgb) => { const t = new THREE.TextureLoader().load(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
  const photos = { ground: loadTex(PHOTO_TEXTURES.ground.url, true), groundNormal: loadTex(PHOTO_TEXTURES.groundNormal.url, false) };
  scene.add(terrain.buildMesh({}, [], photos));

  water = new Water({ renderer, terrain }); // oceano FFT do pacote da água
  scene.add(water.mesh);
  // Desempenho: reflexo só do céu (o planar desenha a cena duas vezes) e malha de ondas mais leve.
  water.setReflection?.('sky');
  water.setQuality?.('baixo');
  // "Ambiente" que a água lê (sol e céu), ligado ao meu céu/neblina.
  waterEnv = {
    scene, sky: env.sky, sunDir: env.sunDir,
    state: { sunColor: env.sun.color, skyTop: new THREE.Color(0x3f78c2), skyHorizon: env.fog.color, get sunIntensity() { return env.sun.intensity; } },
  };

  hud.setProgress(0.55, 'Plantando a floresta…');
  bridges = new Bridges(terrain, generator.lake);
  scene.add(bridges.build(collisions));
  const models = await loadTreeModels((p) => hud.setProgress(0.55 + p * 0.25)).catch((e) => { console.warn('Árvores .glb indisponíveis, usando as simples', e); return null; });
  vegetation = new Vegetation({ terrain, generator, collisions, models, bridges });
  await vegetation.build((p) => hud.setProgress(0.55 + p * 0.3));
  scene.add(vegetation.group);
  const grassModels = await loadGrassModels().catch((e) => { console.warn('Capim indisponível', e); return {}; });
  grass = new Grass({ terrain, bridges, models: grassModels });
  scene.add(grass.group);

}
const corn = buildCornucopia(terrain, collisions, terrain.heightAt(0, 0));
scene.add(corn.group);
hud.setProgress(0.88, 'Carregando o personagem…');
const barrier = new Barrier(scene, audio, hud);
const player = new Player({ terrain, collisions, barrier, hud, audio });
await player.load(`${import.meta.env.BASE_URL}assets/models/Y_Bot.fbx`);
scene.add(player.root);

// Ponto de partida: uma das 24 plataformas em volta da Cornucópia (olhando para ela).
const start = corn.starts[Math.floor(corn.starts.length * 0.5)];
player.spawnPoint = start;
player.spawn(start.x, start.z, start.yaw);

// Bot de teste: numa plataforma ao lado, na frente da Cornucópia.
const bot = new Bot({ terrain, collisions, barrier, audio });
await bot.load(`${import.meta.env.BASE_URL}assets/models/Y_Bot.fbx`);
scene.add(bot.p.root);
const bs = corn.starts[(corn.starts.indexOf(start) + 3) % corn.starts.length];
bot.spawn(bs.x, bs.z, bs.yaw);
bot.p.frozen = true; // o bot também espera o canhão
player.fighters = bot.p.fighters = [player, bot.p];
// Armas (machado, tridente, espadão, espada e escudo) espalhadas pela Cornucópia; quem morre larga a sua.
const weaponModels = await loadWeaponModels();
const pickups = new WeaponPickups(scene, weaponModels, terrain);
for (const [type, x, z] of [['axe', -3, 11], ['trident', 3.5, 10.5], ['axe', -10, 17], ['trident', 10, 16], ['axe', 14, -6], ['trident', -14, -8], ['gsword', 0, 13], ['sword', -6, 14.5], ['gsword', 16, 4], ['sword', -16, 2]]) pickups.spawn(type, x, z);
player.pickups = bot.p.pickups = pickups;
// Lanças arremessadas (tecla X com o tridente)
const throws = new SpearThrows({ scene, models: weaponModels, pickups, terrain, barrier });
player.onThrow = bot.p.onThrow = (who, from, dir) => { throws.launch(who, from, dir); audio.whoosh?.(1.6); };
function grab(who) { // pega a arma mais perto (larga a que estiver na mão)
  if (who.fin || !who.alive) return false; // no meio da finalização (ou morto) não troca de arma
  const it = pickups.nearest(who.pos.x, who.pos.z, 2.3);
  if (!it) return false;
  const old = who.weapon?.type;
  if (!who.equip(it.type, weaponModels)) return false;
  pickups.take(it);
  if (old) pickups.spawn(old, who.pos.x + 0.8, who.pos.z + 0.4);
  audio.step?.('dirt', false);
  return true;
}
bot.world = { pickups, grab };
const combat = new CombatFx(scene, audio, hud, () => player);
player.combat = bot.p.combat = combat;
player.bridges = bot.p.bridges = bridges;

hud.buildMinimap(terrain);
if (MAP === 'arena') { const el = document.getElementById('biome'); if (el) el.textContent = 'Arena'; }
hud.setProgress(1);
hud.hideLoading();

// ---------------- Controles ----------------
const input = { fwd: false, back: false, left: false, right: false, sprint: false, jump: false, guard: false };
const keys = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyQ: 'guard' };
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'KeyF') attack(player.mainAttack);
  if (e.code === 'KeyE') attack('elbowV');
  if (e.code === 'KeyK') attack('knee'); // joelhada
  if (e.code === 'KeyZ') player.requestDodge(); // esquiva (direção: para onde estiver andando)
  if (e.code === 'KeyU') attack('uppercut');
  if (e.code === 'KeyV') attack('kick');
  if (e.code === 'KeyT') { audio.start(); grab(player); }
  if (e.code === 'KeyG' && !player.fin) player.dropWeapon();
  if (e.code === 'KeyX') { audio.start(); player.tryThrow(); } // arremessa o tridente
  if (e.code === 'KeyC') player.toggleCrouch();
  if (e.code === 'KeyO') quality.next(); // qualidade gráfica
  if (e.code === 'KeyR') { audio.start(); player.tryFinisher(); } // finalização: arremesso de ombro
  if (e.code === 'KeyB') { bot.hostile = !bot.hostile; hud.message(bot.hostile ? 'BOT: LUTA' : 'BOT: BONECO'); }
  const k = keys[e.code]; if (k) { input[k] = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { const k = keys[e.code]; if (k) input[k] = false; });
// Perdeu o foco (trocou de aba/janela): solta tudo, senão o personagem fica correndo sozinho.
const releaseKeys = () => { for (const k of Object.keys(input)) input[k] = false; };
addEventListener('blur', releaseKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseKeys(); });
// A câmera nasce atrás do jogador, olhando para o centro da arena (camYaw = 0 → câmera ao sul, olhando para o norte).
let camYaw = Math.atan2(player.pos.x, player.pos.z), camPitch = 0.28, camDist = 5.2;
let locked = false, dragging = false;
let lockFailed = false; // alguns navegadores/iframes não liberam a captura do mouse
canvas.addEventListener('click', () => { audio.start(); if (!locked && !lockFailed) try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => { lockFailed = true; hud.lockFailed(); }); } catch { lockFailed = true; hud.lockFailed(); } });
document.addEventListener('pointerlockerror', () => { lockFailed = true; hud.lockFailed(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; hud.setLocked(locked); });
canvas.addEventListener('mousedown', (e) => {
  dragging = true;
  if (locked || lockFailed) attack(e.button === 2 ? 'elbowV' : e.button === 1 ? 'uppercut' : player.mainAttack); // esquerdo = soco, direito = cotovelada, do meio = uppercut
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Golpe do jogador: vira para o inimigo mais perto (mira assistida) ou para onde a câmera olha.
function attack(kind) {
  audio.start();
  const near = player.nearestEnemy(4);
  const yaw = near ? Math.atan2(near.pos.x - player.pos.x, near.pos.z - player.pos.z) : camYaw + Math.PI;
  player.tryAttack(kind, yaw);
}
addEventListener('mouseup', () => { dragging = false; });
addEventListener('mousemove', (e) => {
  if (!locked && !dragging) return;
  camYaw -= e.movementX * 0.0025;
  camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.0025, -0.35, 1.3);
});
addEventListener('wheel', (e) => { camDist = THREE.MathUtils.clamp(camDist + Math.sign(e.deltaY) * 0.6, 2.2, 12); }, { passive: true });

// Gancho de teste/depuração (console): window.__game
// Contagem regressiva nas plataformas (ninguém sai antes do canhão).
let countdown = 6;
player.frozen = true;
let lastShown = -1;
const startGames = () => { countdown = 0; player.frozen = false; bot.p.frozen = false; hud.count('QUE OS JOGOS COMECEM!'); setTimeout(() => hud.count(''), 2200); audio.cannon(); };
window.__game = { camDist: (d) => { camDist = d; }, pickups, weaponModels, grab, water, bot, startGames, corn, player, terrain, barrier, ARENA, THREE, camera, setCam: (y, p) => { camYaw = y; camPitch = p; }, input, scene, renderer, __thr: throws, STYLES };

// ---------------- Laço principal ----------------
let last = performance.now();
const w = new Float32Array(BIOMES.length);
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3();
let t = 0;
function frame() {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now;
  t += dt;
  if (countdown > 0) {
    countdown -= dt;
    const shown = Math.ceil(countdown);
    if (countdown <= 0) startGames();
    else if (shown !== lastShown) { lastShown = shown; hud.count(String(shown)); audio.beep(shown === 1); }
  }
  const cdt = dt * combat.timeScale(); // hit-stop: o tempo quase para por um instante quando um golpe acerta
  player.update(cdt, input, camYaw);
  bot.update(cdt, player);
  // Os lutadores não se atravessam.
  { const dx = bot.p.pos.x - player.pos.x, dz = bot.p.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    // (na finalização não: os corpos seguem o clipe, colados de propósito; empurrar só sacudia `pos` e a câmera)
    if (d < 0.85 && d > 1e-4 && bot.p.alive && player.alive && !player.fin && !bot.p.fin) { const k = (0.85 - d) / 2 / d; player.pos.x -= dx * k; player.pos.z -= dz * k; bot.p.pos.x += dx * k; bot.p.pos.z += dz * k; } }
  barrier.update(dt, player.pos);

  // Câmera em terceira pessoa (a câmera do jogo olha para -Z quando camYaw = 0).
  camTarget.set(player.pos.x, player.pos.y + 1.45, player.pos.z);
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  camPos.set(camTarget.x + Math.sin(camYaw) * cp * camDist, camTarget.y + sp * camDist, camTarget.z + Math.cos(camYaw) * cp * camDist);
  const minY = terrain.heightAt(camPos.x, camPos.z) + 0.5;
  if (camPos.y < minY) camPos.y = minY;
  if (combat.shake > 0) { camPos.x += (Math.random() - 0.5) * combat.shake; camPos.y += (Math.random() - 0.5) * combat.shake; camPos.z += (Math.random() - 0.5) * combat.shake; }
  if (player.stun > 0 && player.stunAge < 0.5) { const s = 0.18 * (1 - player.stunAge / 0.5); camPos.x += (Math.random() - 0.5) * s; camPos.y += (Math.random() - 0.5) * s; }
  { const fovT = 65 + Math.min(10, Math.max(0, (player.speedNow - 3) * 3)); if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * 0.08; camera.updateProjectionMatrix(); } }
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  terrain.weightsAt(player.pos.x, player.pos.z, w);
  env.update(player.pos, w, dt);
  water.update(t, waterEnv, camera);
  combat.update(dt);
  { const pk = !player.finishTarget() && pickups.nearest(player.pos.x, player.pos.z, 2.3);
    hud.prompt(player.finishTarget() ? 'R — FINALIZAR' : pk ? `T — PEGAR ${WEAPONS[pk.type].label}` : ''); }
  pickups.update(dt);
  throws.update(cdt, player.fighters);
  vegetation.update(player.pos);
  grass.update(player.pos, t);
  let bi = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[bi]) bi = i;
  if (MAP === 'ilha') hud.setBiome(bi);
  hud.update(dt);
  if (quality.update(dt)) hud.drawMinimap(player.pos, player.yaw);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
