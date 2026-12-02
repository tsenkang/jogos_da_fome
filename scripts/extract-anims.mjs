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
  const CUT = { block: [54, 99], kick: [15, 60], uppercut: [0, 42], daggerStab: [9, 81], axHoriz: [0, 50], axDown: [0, 46], axBackhand: [0, 59], hardLand: [0, 42], gsSlash: [0, 34], gsSlash3: [0, 46], gsAttack: [0, 50], swSlash: [0, 33], swSlash3: [0, 40], swAttack: [0, 40], jabCross: [7, 34], dodgeDuck: [0, 26], dodgeBack: [2, 57], dodgeIn: [2, 33], knee: [8, 40], elbowPunch: [8, 34], fallFlat: [0, 62], bigHead: [3, 47], ribHit: [5, 46], sideHit: [2, 46], headHit: [2, 34] };
  // Reações com deslocamento que o jogo reaplica ao corpo (root motion): curva x/z em pares (cm, 30 q/s).
  const ROOT = ['sideHit', 'fallFlat'];
  let rootR = null;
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
  // Esquivas: guarda a curva do quadril no chão (x, z por quadro a 30 fps, relativa ao 1º quadro, em unidades do
  // osso) antes de apagá-la. O jogo move o corpo pela derivada dela, e os pés ficam plantados.
  let root = null;
  if (/^dodge/.test(name)) {
    const t = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
    const n = Math.round(clip.duration * 30) + 1, x = [], z = [], v = [0, 0, 0];
    for (let i = 0; i < n; i++) { t.createInterpolant(v).evaluate(i / 30); x.push(v[0]); z.push(v[2]); }
    root = { fps: 30, x: x.map((a) => +(a - x[0]).toFixed(2)), z: z.map((a) => +(a - z[0]).toFixed(2)) };
  }
  // Sem "root motion": o quadril não anda para frente/para o lado (quem move o personagem é o jogo).
  for (const t of clip.tracks) {
    if (/Hips\.position$/.test(t.name) && !/^throw/.test(name)) { // clipes a dois (throw*) mantêm o deslocamento: ele posiciona um em relação ao outro
      const v = t.values;
      if (ROOT.includes(name)) { rootR = []; for (let i = 0; i < v.length; i += 3) rootR.push(+(v[i] - v[0]).toFixed(1), +(v[i + 2] - v[2]).toFixed(1)); }
      for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
    }
  }
  // (sem optimize: ele apaga trilhas paradas e o osso voltaria à pose T enquanto o clipe toca)
  const j = THREE.AnimationClip.toJSON(clip);
  // números com menos casas para o arquivo ficar pequeno
  for (const t of j.tracks) { t.times = t.times.map((x) => +x.toFixed(4)); t.values = t.values.map((x) => +x.toFixed(4)); }
  if (root) j.root = root;
  if (rootR) j.root = rootR; // reações: o jogo move o corpo junto com esta curva (respeitando colisões)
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
