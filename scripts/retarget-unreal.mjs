// Converte uma animação de esqueleto Unreal (pelvis, spine_01, upperarm_l…) de um .glb para o Y Bot do
// Mixamo e acrescenta ao anims.json. Para cada osso: rotação do osso no mundo em relação ao repouso da fonte,
// aplicada ao repouso do Y Bot depois de alinhar a direção do osso nos dois repousos.
// Uso: node scripts/retarget-unreal.mjs fonte.glb nome início fim [sufixo_do_esqueleto] [fração_do_deslocamento_horizontal=1] [sufixo_de_referência]
//   Com sufixo_de_referência (use "-" para o esqueleto sem sufixo), a posição e o giro saem no referencial desse
//   outro esqueleto (origem no quadril dele no início): serve para clipes a dois (finalização agressor + vítima).
//   ex.: node scripts/retarget-unreal.mjs morte.glb death 0.3 3.6 _2 0.5
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const [src, name, t0s, t1s, sufArg = '', hzs = '1', refArg] = process.argv.slice(2);
const suf = sufArg === '-' ? '' : sufArg;
const HZ = +hzs; // quanto do deslocamento horizontal do quadril fica (o personagem não sai do lugar da colisão)
const T0 = +t0s, T1 = +t1s, FPS = 30;
const buf = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const g = await new GLTFLoader().parseAsync(buf(src), '');
const tgt = new FBXLoader().parse(buf('public/assets/models/Y_Bot.fbx'), '');

const bonesOf = (sf) => { // ossos da fonte (do esqueleto escolhido pelo sufixo)
  const out = {}, re = new RegExp(`^(.+?)${sf}_\\d+$`);
  g.scene.traverse((o) => { const m = o.name.match(re); if (m && !(m[1] in out) && (sf || !/_2$/.test(m[1]))) out[m[1]] = o; });
  return out;
};
const S = bonesOf(suf);
const REF = refArg ? bonesOf(refArg === '-' ? '' : refArg) : null;
const T = {}; tgt.traverse((o) => { if (o.isBone) { const k = o.name.replace(/mixamorig:?/, ''); T[k] ??= o; } });

// osso do Mixamo ← [osso Unreal, osso Unreal para onde ele aponta (define a direção)]
const MAP = {
  Hips: ['pelvis', 'spine_01'], Spine: ['spine_01', 'spine_02'], Spine1: ['spine_02', 'spine_03'], Spine2: ['spine_03', 'neck_01'],
  Neck: ['neck_01', 'head'], Head: ['head', null],
};
for (const [s, m] of [['l', 'Left'], ['r', 'Right']]) Object.assign(MAP, {
  [`${m}Shoulder`]: [`clavicle_${s}`, `upperarm_${s}`], [`${m}Arm`]: [`upperarm_${s}`, `lowerarm_${s}`], [`${m}ForeArm`]: [`lowerarm_${s}`, `hand_${s}`],
  [`${m}Hand`]: [`hand_${s}`, `middle_01_${s}`], [`${m}UpLeg`]: [`thigh_${s}`, `calf_${s}`], [`${m}Leg`]: [`calf_${s}`, `foot_${s}`],
  [`${m}Foot`]: [`foot_${s}`, `ball_${s}`], [`${m}ToeBase`]: [`ball_${s}`, null],
});
const TCHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' };
for (const m of ['Left', 'Right']) Object.assign(TCHILD, { [`${m}Shoulder`]: `${m}Arm`, [`${m}Arm`]: `${m}ForeArm`, [`${m}ForeArm`]: `${m}Hand`, [`${m}Hand`]: `${m}HandMiddle1`, [`${m}UpLeg`]: `${m}Leg`, [`${m}Leg`]: `${m}Foot`, [`${m}Foot`]: `${m}ToeBase` });
const order = Object.keys(MAP).filter((k) => T[k] && S[MAP[k][0]]);

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
// repouso da fonte: o primeiro quadro do trecho (personagem em pé)
const mx = new THREE.AnimationMixer(g.scene); mx.clipAction(g.animations[0]).play();
mx.setTime(T0); g.scene.updateMatrixWorld(true);
const srcRestQ = {}, srcDir = {};
for (const k of order) { const [a, b] = MAP[k]; srcRestQ[k] = wq(S[a]); if (b && S[b]) srcDir[k] = wp(S[b]).sub(wp(S[a])).normalize(); }
tgt.updateMatrixWorld(true);
const tgtRestQ = {}, tgtDir = {};
for (const k of order) { tgtRestQ[k] = wq(T[k]); if (TCHILD[k] && T[TCHILD[k]]) tgtDir[k] = wp(T[TCHILD[k]]).sub(wp(T[k])).normalize(); }
// giro entre os dois mundos (em torno de Y): o "esquerda" dos ombros da fonte vira o do alvo
const sl = wp(S.upperarm_l).sub(wp(S.upperarm_r)).setY(0).normalize(), tl = wp(T.LeftArm).sub(wp(T.RightArm)).setY(0).normalize();
const C = new THREE.Quaternion().setFromUnitVectors(sl, tl), Ci = C.clone().invert();
// referencial comum (clipes a dois): giro e origem do outro esqueleto; o corpo inteiro gira junto (Qrel)
const Cref = REF ? new THREE.Quaternion().setFromUnitVectors(wp(REF.upperarm_l).sub(wp(REF.upperarm_r)).setY(0).normalize(), tl) : C;
const Qrel = Cref.clone().multiply(Ci);
const origin = REF ? wp(REF.pelvis).setY(0) : null;
const R = {};
for (const k of order) {
  if (srcDir[k] && tgtDir[k]) R[k] = new THREE.Quaternion().setFromUnitVectors(tgtDir[k], srcDir[k].clone().applyQuaternion(C));
  else R[k] = R[Object.keys(TCHILD).find((p) => TCHILD[p] === k)] ?? new THREE.Quaternion();
}
// escala: altura do quadril
const srcHip0 = wp(S.pelvis), tgtHip0 = wp(T.Hips);
const kH = tgtHip0.y / srcHip0.y;

const times = [], vals = {}; for (const k of order) vals[k] = []; const hipPos = [];
const n = Math.round((T1 - T0) * FPS);
for (let i = 0; i <= n; i++) {
  const t = T0 + i / FPS; mx.setTime(t); g.scene.updateMatrixWorld(true); times.push(i / FPS);
  const world = {};
  for (const k of order) {
    const d = wq(S[MAP[k][0]]).multiply(srcRestQ[k].clone().invert()); // giro desde o repouso, no mundo da fonte
    const dT = C.clone().multiply(d).multiply(Ci);
    world[k] = Qrel.clone().multiply(dT.multiply(R[k]).multiply(tgtRestQ[k]));
  }
  for (const k of order) { // mundo → local (o pai já foi calculado, ou é o do repouso)
    const parent = T[k].parent, pq = world[parent.name.replace(/mixamorig:?/, '')] ?? wq(parent);
    vals[k].push(...pq.clone().invert().multiply(world[k]).toArray());
  }
  let p;
  if (REF) { // posição no referencial comum: horizontal a partir do quadril do outro, altura pela própria escala
    const h = wp(S.pelvis), d = h.clone().setY(0).sub(origin).applyQuaternion(Cref).multiplyScalar(kH * HZ);
    p = V3(tgtHip0.x + d.x, h.y * kH, tgtHip0.z + d.z);
  } else {
    const dp = wp(S.pelvis).sub(srcHip0).applyQuaternion(C).multiplyScalar(kH); // deslocamento do quadril
    dp.x *= HZ; dp.z *= HZ;
    p = tgtHip0.clone().add(dp);
  }
  hipPos.push(...T.Hips.parent.worldToLocal(p).toArray());
}
const tracks = [new THREE.VectorKeyframeTrack('mixamorigHips.position', times, hipPos)];
for (const k of order) tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${k}.quaternion`, times, vals[k]));
// ossos sem par (dedos etc.) ficam parados na pose de repouso
for (const [k, b] of Object.entries(T)) if (!order.includes(k)) tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${k}.quaternion`, [0, times.at(-1)], [...b.quaternion.toArray(), ...b.quaternion.toArray()]));
const clip = new THREE.AnimationClip(name, times.at(-1), tracks);
const j = THREE.AnimationClip.toJSON(clip);
for (const t of j.tracks) { t.times = t.times.map((x) => +x.toFixed(4)); t.values = t.values.map((x) => +x.toFixed(4)); }
const OUT = 'public/assets/models/anims.json', all = JSON.parse(fs.readFileSync(OUT, 'utf8'));
all[name] = j; fs.writeFileSync(OUT, JSON.stringify(all));
console.log(name, clip.duration.toFixed(2) + 's', order.length, 'ossos', 'escala', kH.toFixed(3), 'quadril final', (hipPos.at(-2) * 0.01).toFixed(2));
