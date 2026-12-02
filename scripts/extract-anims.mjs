// Extrai as animações dos FBX do Mixamo para um JSON pequeno (public/assets/models/anims.json).
// Uso: node scripts/extract-anims.mjs walk=walk.fbx run=run.fbx punch=punch.fbx ...
//      --merge: mantém os clipes que já estão no anims.json e só acrescenta/troca os passados.
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const args = process.argv.slice(2);
const merge = args.includes('--merge');
const pairs = args.filter((a) => a.includes('=')).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]);
const OUT = 'public/assets/models/anims.json';
const out = merge && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
for (const [name, file] of pairs) {
  const buf = fs.readFileSync(file);
  const fbx = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  let clip = fbx.animations[0];
  // Clipes a dois: só o trecho útil (1,2 s … 5,0 s do original: do contato até a vítima no chão).
  if (/^throw/.test(name)) clip = THREE.AnimationUtils.subclip(clip, name, 36, 150, 30);
  // Só o trecho útil de cada clipe (30 quadros/s): bloqueio parado (sem o tranco do meio), chute e uppercut.
  const CUT = { block: [54, 99], kick: [15, 60], uppercut: [0, 42], daggerStab: [9, 81], axHoriz: [0, 50], axDown: [0, 46], axBackhand: [0, 59], hardLand: [0, 42], gsSlash: [0, 34], gsSlash3: [0, 46], gsAttack: [0, 50], swSlash: [0, 33], swSlash3: [0, 40], swAttack: [0, 40], jabCross: [0, 33], dodgeDuck: [0, 30], dodgeBack: [0, 57], dodgeIn: [0, 33], knee: [0, 36], elbowPunch: [0, 39], fallFlat: [0, 45], bigHead: [0, 40], ribHit: [0, 40], sideHit: [0, 42] };
  if (CUT[name]) clip = THREE.AnimationUtils.subclip(clip, name, CUT[name][0], CUT[name][1], 30);
  // O subclip apaga as trilhas que só têm quadro fora do trecho (ossos parados): sem elas o osso voltaria à
  // pose T. Recoloca cada uma como valor constante.
  if (clip !== fbx.animations[0]) {
    const have = new Set(clip.tracks.map((t) => t.name));
    for (const t of fbx.animations[0].tracks) {
      if (have.has(t.name)) continue;
      const n = t.getValueSize();
      clip.tracks.push(new t.constructor(t.name, [0, clip.duration], [...t.values.slice(0, n), ...t.values.slice(0, n)]));
    }
  }
  clip.name = name;
  // Sem "root motion": o quadril não anda para frente/para o lado (quem move o personagem é o jogo).
  for (const t of clip.tracks) {
    if (/Hips\.position$/.test(t.name) && !/^throw/.test(name)) { // clipes a dois (throw*) mantêm o deslocamento: ele posiciona um em relação ao outro
      const v = t.values;
      for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
    }
  }
  // (sem optimize: ele apaga trilhas paradas e o osso voltaria à pose T enquanto o clipe toca)
  const j = THREE.AnimationClip.toJSON(clip);
  // números com menos casas para o arquivo ficar pequeno
  for (const t of j.tracks) { t.times = t.times.map((x) => +x.toFixed(4)); t.values = t.values.map((x) => +x.toFixed(4)); }
  out[name] = j;
  console.log(name, clip.duration.toFixed(2) + 's', clip.tracks.length, 'tracks', clip.tracks.slice(0, 3).map((t) => t.name));
}
// "idle": primeiro quadro de look1 mantido parado (base de quando o personagem está em pé, sem fazer nada).
if (out.look1 && !merge) {
  const idle = JSON.parse(JSON.stringify(out.look1));
  idle.name = 'idle'; idle.duration = 1; idle.uuid = undefined;
  for (const t of idle.tracks) { const n = t.values.length / t.times.length; t.values = [...t.values.slice(0, n), ...t.values.slice(0, n)]; t.times = [0, 1]; }
  out.idle = idle;
}
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(fs.statSync(OUT).size / 1024 | 0, 'KB');
