// Pegada da arma ao longo de um clipe convertido por retarget-unreal.mjs: onde a lança do arquivo Unreal está
// em relação à mão direita, levada para o referencial da mão direita do Y Bot (o mesmo mapeamento do retarget).
// Gera, para cada quadro do clipe, o giro e a posição do "holder" da arma do jogo (cabeça da arma em +Y,
// lâmina larga em X) dentro do osso RightHand. Grava em public/assets/models/grips.json[nome].
// Uso: node scripts/weapon-grip-unreal.mjs fonte.glb nome início fim [sufixo_do_esqueleto] [osso_da_arma]
//   ex.: node scripts/weapon-grip-unreal.mjs death_src.glb spearAgg 0.2 7.4 - S_Weapon_Spear_02
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const [src, name, t0s, t1s, sufArg = '-', weaponBone = 'S_Weapon_Spear_02'] = process.argv.slice(2);
const suf = sufArg === '-' ? '' : sufArg;
const T0 = +t0s, T1 = +t1s, FPS = 30;
const buf = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const g = await new GLTFLoader().parseAsync(buf(src), '');
const tgt = new FBXLoader().parse(buf('public/assets/models/Y_Bot.fbx'), '');
const S = {}, re = new RegExp(`^(.+?)${suf}_\\d+$`);
g.scene.traverse((o) => { const m = o.name.match(re); if (m && !(m[1] in S) && (suf || !/_2$/.test(m[1]))) S[m[1]] = o; });
const T = {}; tgt.traverse((o) => { if (o.isBone) { const k = o.name.replace(/mixamorig:?/, ''); T[k] ??= o; } });
const W = S[weaponBone];
if (!W) throw new Error(`osso ${weaponBone}${suf} não encontrado`);

// a malha da arma: eixo comprido e lado da cabeça (mais vértices na ponta)
const pts = [];
g.scene.traverse((o) => {
  if (!o.isSkinnedMesh) return;
  const bi = o.skeleton.bones.indexOf(W); if (bi < 0) return;
  const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
  for (let i = 0; i < pos.count; i++) {
    let w = 0; for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === bi) w += sw.getComponent(i, c);
    if (w > 0.5) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[bi]));
  }
});
const box = new THREE.Box3().setFromPoints(pts), sz = box.getSize(new THREE.Vector3());
const ax = sz.x > sz.y && sz.x > sz.z ? 'x' : sz.y > sz.z ? 'y' : 'z';
const nLo = pts.filter((p) => p[ax] < box.min[ax] + 0.15 * sz[ax]).length, nHi = pts.filter((p) => p[ax] > box.max[ax] - 0.15 * sz[ax]).length;
const head = new THREE.Vector3(); head[ax] = nHi >= nLo ? 1 : -1; // direção da cabeça no osso da arma
const others = ['x', 'y', 'z'].filter((k) => k !== ax), wide = sz[others[0]] >= sz[others[1]] ? others[0] : others[1];
const flat = new THREE.Vector3(); flat[wide] = 1; // largura da lâmina
// osso da arma → holder do jogo (Y = cabeça, X = largura, Z = X × Y)
const B = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(flat, head, flat.clone().cross(head)));

const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3());
const mx = new THREE.AnimationMixer(g.scene); mx.clipAction(g.animations[0]).play();
mx.setTime(T0); g.scene.updateMatrixWorld(true);
// o mesmo mapeamento mão Unreal → RightHand do Y Bot de retarget-unreal.mjs (repouso = primeiro quadro)
const srcRestQ = wq(S.hand_r), srcDir = wp(S.middle_01_r).sub(wp(S.hand_r)).normalize();
tgt.updateMatrixWorld(true);
const tgtRestQ = wq(T.RightHand), tgtDir = wp(T.RightHandMiddle1).sub(wp(T.RightHand)).normalize();
const sl = wp(S.upperarm_l).sub(wp(S.upperarm_r)).setY(0).normalize(), tl = wp(T.LeftArm).sub(wp(T.RightArm)).setY(0).normalize();
const C = new THREE.Quaternion().setFromUnitVectors(sl, tl), Ci = C.clone().invert();
const R = new THREE.Quaternion().setFromUnitVectors(tgtDir, srcDir.clone().applyQuaternion(C));
const kH = wp(T.Hips).y / wp(S.pelvis).y;
const Mi = srcRestQ.clone().invert().multiply(Ci).multiply(R).multiply(tgtRestQ).invert(); // mão Y Bot = (…)·mão Unreal·M
const tgtHandWS = T.RightHand.getWorldScale(new THREE.Vector3()).x;

const times = [], q = [], p = [];
const n = Math.round((T1 - T0) * FPS);
let prev = null;
for (let i = 0; i <= n; i++) {
  mx.setTime(T0 + i / FPS); g.scene.updateMatrixWorld(true);
  const qh = wq(S.hand_r), qr = qh.clone().invert().multiply(wq(W)); // arma no referencial da mão (mundo da fonte)
  const d = wp(W).sub(wp(S.hand_r)).applyQuaternion(qh.clone().invert()); // posição da arma, eixos da mão
  const ql = Mi.clone().multiply(qr).multiply(B);
  if (prev && prev.dot(ql) < 0) ql.set(-ql.x, -ql.y, -ql.z, -ql.w); // mesmo hemisfério (interpolação sem volta)
  prev = ql;
  const pl = d.applyQuaternion(Mi).multiplyScalar(kH / tgtHandWS); // unidades locais da mão do Y Bot
  times.push(+(i / FPS).toFixed(4)); q.push(...ql.toArray().map((x) => +x.toFixed(4))); p.push(...pl.toArray().map((x) => +x.toFixed(2)));
}
const OUT = 'public/assets/models/grips.json';
const all = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
all[name] = { times, q, p };
fs.writeFileSync(OUT, JSON.stringify(all));
console.log(name, times.length, 'quadros', 'eixo', ax, 'cabeça', head[ax] > 0 ? '+' : '-', 'largura', wide, 'pegada 0 s:', p.slice(0, 3), q.slice(0, 4));
