// Golpes do tridente animados à mão (keyframes + cinemática inversa) no esqueleto do Y Bot.
// Cada keyframe diz onde está a lança (ponto da mão direita, direção, giro), como o tronco gira/inclina,
// quanto o quadril desce/avança e para onde vai o pé da frente. Braços e pernas são resolvidos por IK
// (as duas mãos ficam no cabo, os pés ficam plantados). A base das pernas é a postura de luta "axIdle".
// Uso: node scripts/author-trident.mjs   → grava trHold, trThrust, trSweep, trStab em anims.json
import fs from 'fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const OUT = 'public/assets/models/anims.json';
const b = fs.readFileSync('public/assets/models/Y_Bot.fbx');
const bot = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
const B = {}; bot.traverse((o) => { if (o.isBone) { const k = o.name.replace(/mixamorig:?/, ''); B[k] ??= o; } });
const A = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const V = (x, y, z) => new THREE.Vector3(x, y, z), cm = 100;
const UP = V(0, 1, 0);

// --- pose base (postura de luta) ---
const mx = new THREE.AnimationMixer(bot); mx.clipAction(THREE.AnimationClip.parse(A.axIdle)).play(); mx.setTime(0); bot.updateMatrixWorld(true);
const base = {}; for (const k in B) base[k] = B[k].quaternion.clone();
const baseHips = B.Hips.position.clone();
mx.stopAllAction(); mx.uncacheRoot(bot);
const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const base0 = {}; for (const k in B) base0[B[k].name] = B[k].quaternion.clone(); // pose de repouso (T): os dedos partem dela
const CURL_AXIS = V(...(process.env.CURL_AXIS ?? '1,0,0').split(',').map(Number)), CURL_SIGN = +(process.env.CURL_SIGN ?? 1);
const THUMB_AXIS = V(...(process.env.THUMB_AXIS ?? '0,0,1').split(',').map(Number)), THUMB_SIGN = +(process.env.THUMB_SIGN ?? 1);
const reset = () => { for (const k in B) B[k].quaternion.copy(base[k]); B.Hips.position.copy(baseHips); bot.updateMatrixWorld(true); };
reset();
const baseFoot = { L: wp(B.LeftFoot), R: wp(B.RightFoot) }, baseFootQ = { L: wq(B.LeftFoot), R: wq(B.RightFoot) };

const setWQ = (bone, q) => { bone.quaternion.copy(wq(bone.parent).invert().multiply(q)); bone.updateMatrixWorld(true); };
const preRot = (bone, q) => setWQ(bone, q.clone().multiply(wq(bone)));
const aim = (bone, child, target) => { // gira o osso para a ponta (filho) ir para target
  const from = wp(child).sub(wp(bone)).normalize(), to = target.clone().sub(wp(bone)).normalize();
  preRot(bone, new THREE.Quaternion().setFromUnitVectors(from, to));
};
/** IK de dois ossos (ombro-cotovelo-punho, quadril-joelho-tornozelo); pole = para onde o cotovelo/joelho aponta. */
function ik(up, mid, end, target, pole) {
  const a = wp(mid).distanceTo(wp(up)), c = wp(end).distanceTo(wp(mid)), o = wp(up);
  const t = target.clone().sub(o); let d = t.length(); d = Math.min(d, (a + c) * 0.999); t.setLength(d);
  const cosA = (a * a + d * d - c * c) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const dir = t.clone().normalize(), side = pole.clone().sub(o); side.sub(dir.clone().multiplyScalar(side.dot(dir))).normalize();
  const elbow = o.clone().add(dir.clone().multiplyScalar(cosA * a)).add(side.multiplyScalar(sinA * a));
  aim(up, mid, elbow); aim(mid, end, o.clone().add(t));
}
/** Rotação com eixo X = x e eixo Y o mais perto possível de yRef. */
const basis = (x, yRef) => { const X = x.clone().normalize(), Z = X.clone().cross(yRef).normalize(), Y = Z.clone().cross(X); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); };
const dirOf = (yaw, pitch) => V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const GRIP = V(0, 8.5, 2.5); // mão → meio da palma (cm, referencial da mão) — igual ao do jogo

/** Monta a pose de um conjunto de parâmetros (metros/radianos, referencial do personagem: +Z frente, +X esquerda). */
function pose(p) {
  reset();
  B.Hips.position.add(V(0, p.hipY * cm, p.hipZ * cm));
  bot.updateMatrixWorld(true);
  preRot(B.Hips, new THREE.Quaternion().setFromAxisAngle(UP, p.hipYaw));
  // tronco: giro, inclinação para a frente e lateral repartidos nas 3 vértebras
  for (const k of ['Spine', 'Spine1', 'Spine2']) {
    const right = V(-1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(UP, p.hipYaw));
    const q = new THREE.Quaternion().setFromAxisAngle(UP, p.yaw / 3).multiply(new THREE.Quaternion().setFromAxisAngle(right, -p.bend / 3));
    preRot(B[k], q);
  }
  // cabeça olha para a frente (compensa o giro do tronco) e um pouco para a ponta da lança
  preRot(B.Neck, new THREE.Quaternion().setFromAxisAngle(UP, (-p.yaw - p.hipYaw) * 0.55));
  preRot(B.Head, new THREE.Quaternion().setFromAxisAngle(UP, (-p.yaw - p.hipYaw) * 0.35));
  // pernas: pés plantados (o da frente pode dar um passo), joelhos para a frente e um pouco para fora
  const fy = p.hipYaw;
  for (const [s, U, M, E, off] of [['L', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 0.25], ['R', 'RightUpLeg', 'RightLeg', 'RightFoot', -0.25]]) {
    const tgt = baseFoot[s].clone(); if (s === 'L') tgt.z += p.step * cm;
    const knee = wp(B[M]).add(V(off * 40, 0, 60).applyAxisAngle(UP, s === 'L' ? fy * 0.5 : fy * 0.3));
    ik(B[U], B[M], B[E], tgt, knee);
    setWQ(B[E], baseFootQ[s]);
  }
  // lança: ponto da mão direita G, direção d (yaw/pitch) e giro em volta do cabo
  const d = dirOf(p.sYaw, p.sPitch), G = V(...p.G).multiplyScalar(cm);
  const yRef = V(0, -1, 0).applyAxisAngle(d, p.roll ?? 0).sub(d.clone().multiplyScalar(d.y)).normalize(); // dedos para baixo, em volta do cabo
  const qR = basis(d, yRef);
  const wristR = G.clone().sub(GRIP.clone().applyQuaternion(qR));
  ik(B.RightArm, B.RightForeArm, B.RightHand, wristR, wp(B.RightArm).add(V(-30, -40, -25)));
  setWQ(B.RightHand, qR);
  // mão esquerda mais à frente no cabo; palma por baixo. free = 1: solta do cabo e vai para aimL (mira/equilíbrio)
  const L = G.clone().add(d.clone().multiplyScalar((p.lh ?? 0.48) * cm)).lerp(V(...p.aimL).multiplyScalar(cm), p.free);
  const qL = basis(d.clone().negate(), yRef.clone().negate().applyAxisAngle(d, 0.6));
  const wristL = L.clone().sub(V(0, 8.5, 2.5).applyQuaternion(qL));
  ik(B.LeftArm, B.LeftForeArm, B.LeftHand, wristL, wp(B.LeftArm).add(V(30, -45, -10)));
  setWQ(B.LeftHand, qL);
  // dedos fechados em volta do cabo (os clipes do Mixamo não trazem a pegada de lança)
  for (const side of ['Right', 'Left']) for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (const j of [1, 2, 3]) {
    const bn = B[`${side}Hand${f}${j}`]; if (!bn) continue;
    bn.quaternion.copy(base0[bn.name]).multiply(new THREE.Quaternion().setFromAxisAngle(CURL_AXIS, CURL_SIGN * (j === 1 ? 1.25 : 1.35) * (p.open ? 1 - p.open : 1)));
  }
  for (const side of ['Right', 'Left']) for (const j of [1, 2, 3]) {
    const bn = B[`${side}HandThumb${j}`]; if (!bn) continue;
    bn.quaternion.copy(base0[bn.name]).multiply(new THREE.Quaternion().setFromAxisAngle(THUMB_AXIS, THUMB_SIGN * (j === 1 ? 0.35 : 0.6)));
  }
  bot.updateMatrixWorld(true);
}

// --- golpes (tempos em s) ---
const GUARD = { G: [-0.14, 1.04, 0.12], sYaw: 0.05, sPitch: 0.14, roll: 0, yaw: -0.3, bend: 0.05, hipYaw: -0.15, hipY: 0, hipZ: 0, step: 0, lh: 0.48, free: 0, aimL: [0.3, 1.4, 0.5] };
const K = (t, ease, over) => ({ t, ease, p: { ...GUARD, ...over } });
const MOVES = {
  // Guarda com respiração: o quadril desce 1,2 cm e o tronco gira/inclina um pouco, em ciclo de 2 s (loop sem emenda).
  trHold: [
    K(0, 'io', {}),
    K(0.7, 'io', { G: [-0.137, 1.056, 0.124], sYaw: 0.075, sPitch: 0.165, roll: 0.04, yaw: -0.31, bend: 0.04, hipY: 0.006 }),
    K(1.3, 'io', { G: [-0.143, 1.03, 0.132], sYaw: 0.03, sPitch: 0.125, roll: -0.03, yaw: -0.335, bend: 0.075, hipY: -0.02, hipZ: 0.015, hipYaw: -0.17 }),
    K(1.95, 'io', { G: [-0.141, 1.035, 0.124], sYaw: 0.065, sPitch: 0.13, roll: 0.015, yaw: -0.305, bend: 0.06, hipY: -0.012, hipZ: 0.007, hipYaw: -0.155 }),
    K(2.6, 'io', {}),
  ],
  // Estocada longa: recua a lança, avança o pé da frente e crava em linha reta.
  trThrust: [
    K(0, 'io', {}),
    K(0.22, 'out', { G: [-0.25, 1.07, -0.30], sPitch: 0.1, yaw: -0.84, bend: -0.06, hipYaw: -0.3, hipY: -0.06, hipZ: -0.15, lh: 0.42 }),
    K(0.28, 'io', { G: [-0.25, 1.07, -0.33], sPitch: 0.09, yaw: -0.88, bend: -0.08, hipYaw: -0.34, hipY: -0.07, hipZ: -0.17, lh: 0.42 }),
    K(0.36, 'in', { G: [-0.02, 1.15, 0.60], sYaw: 0.02, sPitch: 0.03, yaw: 0.18, bend: 0.2, hipYaw: 0.05, hipY: -0.11, hipZ: 0.22, step: 0.24, lh: 0.56 }),
    K(0.40, 'out', { G: [-0.02, 1.15, 0.585], sYaw: 0.02, sPitch: 0.03, yaw: 0.17, bend: 0.19, hipYaw: 0.04, hipY: -0.115, hipZ: 0.21, step: 0.24, lh: 0.56 }),
    K(0.52, 'io', { G: [-0.03, 1.14, 0.575], sYaw: 0.02, sPitch: 0.04, yaw: 0.15, bend: 0.18, hipYaw: 0.03, hipY: -0.115, hipZ: 0.2, step: 0.24, lh: 0.55 }),
    K(0.72, 'io', { G: [-0.12, 1.06, 0.22], sYaw: 0.04, sPitch: 0.11, yaw: -0.2, bend: 0.08, hipYaw: -0.1, hipY: -0.03, hipZ: 0.03, step: 0.05, lh: 0.5 }),
    K(1.0, 'io', {}),
  ],
  // Varrida baixa: da direita para a esquerda, girando o tronco, a ponta passa na altura da cintura.
  trSweep: [
    K(0, 'io', {}),
    K(0.26, 'out', { G: [-0.28, 1.04, -0.04], sYaw: -1.6, sPitch: -0.02, roll: 0.1, yaw: -1.05, hipYaw: -0.7, hipY: -0.05, hipZ: -0.08, bend: 0.02, lh: 0.44 }),
    K(0.36, 'in', { G: [-0.26, 1.03, 0.08], sYaw: -1.35, sPitch: -0.03, roll: 0.1, yaw: -0.8, hipYaw: -0.2, hipY: -0.08, hipZ: 0.02, bend: 0.1, step: 0.12, lh: 0.46 }),
    K(0.47, 'in', { G: [-0.07, 1.01, 0.56], sYaw: -0.1, sPitch: -0.04, yaw: -0.05, hipYaw: 0.2, hipY: -0.11, hipZ: 0.12, bend: 0.18, step: 0.22, lh: 0.5 }),
    K(0.58, 'out', { G: [0.14, 1.02, 0.38], sYaw: 1.35, sPitch: -0.02, roll: -0.1, yaw: 0.6, hipYaw: 0.45, hipY: -0.11, hipZ: 0.12, bend: 0.16, step: 0.22, lh: 0.5 }),
    K(0.74, 'io', { G: [0.18, 1.04, 0.28], sYaw: 1.8, sPitch: 0.02, roll: -0.12, yaw: 0.8, hipYaw: 0.5, hipY: -0.1, hipZ: 0.08, bend: 0.12, step: 0.2, lh: 0.49 }),
    K(1.15, 'io', {}),
  ],
  // Golpe de cima: ergue a lança acima da cabeça e crava para baixo e para a frente.
  trStab: [
    K(0, 'io', {}),
    K(0.30, 'out', { G: [-0.60, 1.60, -0.12], sYaw: 0.30, sPitch: -0.30, roll: 0.5, yaw: -0.45, bend: -0.16, hipYaw: -0.22, hipY: 0.01, hipZ: -0.06, lh: 0.4 }),
    K(0.42, 'io', { G: [-0.61, 1.63, -0.15], sYaw: 0.30, sPitch: -0.28, roll: 0.5, yaw: -0.48, bend: -0.18, hipYaw: -0.24, hipY: 0.01, hipZ: -0.07, lh: 0.4 }),
    K(0.56, 'in', { G: [-0.27, 1.28, 0.76], sYaw: 0.10, sPitch: -0.38, roll: 0.2, yaw: 0.08, bend: 0.32, hipYaw: 0.05, hipY: -0.19, hipZ: 0.22, step: 0.32, lh: 0.45 }),
    K(0.66, 'out', { G: [-0.25, 1.24, 0.66], sYaw: 0.10, sPitch: -0.40, roll: 0.2, yaw: 0.06, bend: 0.34, hipYaw: 0.04, hipY: -0.21, hipZ: 0.20, step: 0.32, lh: 0.45 }),
    K(0.86, 'io', { G: [-0.22, 1.12, 0.30], sYaw: 0.07, sPitch: -0.05, roll: 0.1, yaw: -0.18, bend: 0.14, hipYaw: -0.08, hipY: -0.08, hipZ: 0.06, step: 0.12, lh: 0.47 }),
    K(1.2, 'io', {}),
  ],
};
// Arremesso: ergue a lança acima do ombro (braço esquerdo aponta o alvo), chicoteia o braço e solta em ~0,46 s.
MOVES.trThrow = [
  K(0, 'io', {}),
  K(0.30, 'out', { G: [-0.38, 1.58, -0.68], sYaw: 0.06, sPitch: 0.18, roll: 0.35, yaw: -1.15, bend: -0.22, hipYaw: -0.5, hipY: -0.04, hipZ: -0.16, free: 1, aimL: [0.36, 1.5, 0.75] }),
  K(0.40, 'io', { G: [-0.34, 1.62, -0.56], sYaw: 0.05, sPitch: 0.14, roll: 0.35, yaw: -0.85, bend: -0.08, hipYaw: 0.05, hipY: -0.06, hipZ: 0.04, step: 0.3, free: 1, aimL: [0.36, 1.45, 0.7] }),
  K(0.47, 'in', { G: [-0.12, 1.68, 0.45], sYaw: 0.02, sPitch: 0.04, roll: 0.1, yaw: 0.35, bend: 0.22, hipYaw: 0.3, hipY: -0.08, hipZ: 0.16, step: 0.3, free: 1, aimL: [0.3, 1.1, -0.12] }),
  K(0.64, 'out', { G: [0.18, 1.02, 0.4], sYaw: 0.2, sPitch: -0.3, roll: 0.1, yaw: 0.6, bend: 0.45, hipYaw: 0.35, hipY: -0.12, hipZ: 0.2, step: 0.3, free: 1, aimL: [0.3, 1.0, -0.2] }),
  K(1.1, 'io', { free: 0.4 }),
];
const EASE = { io: (u) => u * u * (3 - 2 * u), in: (u) => u * u * u, out: (u) => 1 - (1 - u) ** 3 };
const lerpP = (a, b, u) => { const r = {}; for (const k in a) r[k] = Array.isArray(a[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * u) : a[k] + (b[k] - a[k]) * u; return r; };
const at = (keys, t) => {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[i + 1], u = Math.min(1, Math.max(0, (t - k0.t) / (k1.t - k0.t)));
  return lerpP(k0.p, k1.p, EASE[k1.ease](u));
};

const FPS = 30;
for (const [name, keys] of Object.entries(MOVES)) {
  const dur = keys.at(-1).t, n = Math.round(dur * FPS), times = [], q = {}, hp = [];
  for (const k in B) q[k] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / FPS; times.push(t); pose(at(keys, t));
    for (const k in B) q[k].push(...B[k].quaternion.toArray());
    hp.push(...B.Hips.position.toArray());
  }
  const tracks = [new THREE.VectorKeyframeTrack('mixamorigHips.position', times, hp)];
  for (const k in B) tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${k}.quaternion`, times, q[k]));
  const j = THREE.AnimationClip.toJSON(new THREE.AnimationClip(name, dur, tracks));
  for (const t of j.tracks) { t.times = t.times.map((x) => +x.toFixed(4)); t.values = t.values.map((x) => +x.toFixed(4)); }
  A[name] = j;
  pose(at(keys, keys[Math.floor(keys.length / 2)].t));
  console.log(name, dur + 's', 'mão dir.', wp(B.RightHand).multiplyScalar(0.01).toArray().map((x) => x.toFixed(2)).join(','), 'pé esq.', wp(B.LeftFoot).multiplyScalar(0.01).toArray().map((x) => x.toFixed(2)).join(','));
}
if (process.env.HEADCHECK) { // menor distância entre o cabo da lança e o centro da cabeça em cada clipe (cm)
  for (const [name, keys] of Object.entries(MOVES)) {
    let worst = 1e9, at_ = 0;
    // no arremesso a lança sai da mão em 0.43 da duração: depois disso não há cabo na mão
    const tEnd = name === 'trThrow' ? keys.at(-1).t * 0.43 : keys.at(-1).t;
    for (let t = 0; t <= tEnd; t += 1 / 60) {
      const p = at(keys, t); pose(p);
      const d = dirOf(p.sYaw, p.sPitch), G = V(...p.G).multiplyScalar(cm);
      const a = G.clone().addScaledVector(d, -0.74 * cm), b = G.clone().addScaledVector(d, 1.21 * cm);
      const h = wp(B.Head).add(V(0, 9, 2)); // centro do crânio
      const ab = b.clone().sub(a), u = Math.max(0, Math.min(1, h.clone().sub(a).dot(ab) / ab.lengthSq()));
      const dist = a.clone().addScaledVector(ab, u).distanceTo(h);
      if (dist < worst) { worst = dist; at_ = t; }
    }
    console.log('HEAD', name, 'menor distância cabo→centro da cabeça', worst.toFixed(1), 'cm em', at_.toFixed(2), 's');
  }
  process.exit(0);
}
if (process.env.MEASURE) { // distância das pontas dos dedos ao cabo (para conferir a pegada)
  const p = { ...GUARD }; pose(p);
  const d = dirOf(p.sYaw, p.sPitch), G = V(...p.G).multiplyScalar(cm);
  const toLine = (x) => { const v = x.clone().sub(G); return v.sub(d.clone().multiplyScalar(v.dot(d))).length(); };
  const r = (side) => ['Index3', 'Middle3', 'Ring3', 'Thumb3'].map((f) => toLine(wp(B[`${side}Hand${f}`])).toFixed(1)).join('/');
  console.log('MEDIDA cm  dir', r('Right'), ' esq', r('Left'), ' palma dir', toLine(wp(B.RightHand)).toFixed(1), 'esq', toLine(wp(B.LeftHand)).toFixed(1));
  process.exit(0);
}
fs.writeFileSync(OUT, JSON.stringify(A));
