import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { BIOMES } from '../config/biomes.js';
import { RENDER } from '../config/worldConfig.js';

/**
 * Céu, sol com sombra que segue o jogador, luz ambiente e neblina.
 * A cor da neblina/luz é misturada conforme o bioma onde o jogador está.
 */
export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.sky = new Sky();
    this.sky.scale.setScalar(4000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 3;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.0025;
    u.mieDirectionalG.value = 0.7;
    // Sol a ~38° de altura.
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), THREE.MathUtils.degToRad(150));
    u.sunPosition.value.copy(this.sunDir);
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xfff0d2, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
    const r = RENDER.shadowRange;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 500 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xd2e2f7, 0x8a6c42, 1);
    scene.add(this.hemi);

    this.fog = new THREE.FogExp2(0xdcc8a3, 0.0006);
    scene.fog = this.fog;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer = renderer;

    this.amb = BIOMES.map((b) => ({
      fog: new THREE.Color(b.ambience.fogColor), dens: b.ambience.fogDensity,
      sun: new THREE.Color(b.ambience.sunColor), sunI: b.ambience.sunIntensity,
      hs: new THREE.Color(b.ambience.hemiSky), hg: new THREE.Color(b.ambience.hemiGround), hi: b.ambience.hemiIntensity,
      exp: b.ambience.exposure,
    }));
    this._c = new THREE.Color();
    this.cur = { fog: new THREE.Color(), dens: 0, sun: new THREE.Color(), sunI: 0, hs: new THREE.Color(), hg: new THREE.Color(), hi: 0, exp: 1 };
  }

  /** @param weights pesos dos biomas no ponto do jogador */
  update(playerPos, weights, dt) {
    const c = this.cur;
    c.fog.setRGB(0, 0, 0); c.sun.setRGB(0, 0, 0); c.hs.setRGB(0, 0, 0); c.hg.setRGB(0, 0, 0);
    let dens = 0, sunI = 0, hi = 0, exp = 0;
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i]; if (!w) continue;
      const a = this.amb[i];
      c.fog.r += a.fog.r * w; c.fog.g += a.fog.g * w; c.fog.b += a.fog.b * w;
      c.sun.r += a.sun.r * w; c.sun.g += a.sun.g * w; c.sun.b += a.sun.b * w;
      c.hs.r += a.hs.r * w; c.hs.g += a.hs.g * w; c.hs.b += a.hs.b * w;
      c.hg.r += a.hg.r * w; c.hg.g += a.hg.g * w; c.hg.b += a.hg.b * w;
      dens += a.dens * w; sunI += a.sunI * w; hi += a.hi * w; exp += a.exp * w;
    }
    const k = 1 - Math.exp(-dt * 1.5); // transição suave ao trocar de bioma
    this.fog.color.lerp(c.fog, k);
    this.fog.density += (dens * 0.8 - this.fog.density) * k;
    this.sun.color.lerp(c.sun, k);
    this.sun.intensity += (sunI - this.sun.intensity) * k;
    this.hemi.color.lerp(c.hs, k);
    this.hemi.groundColor.lerp(c.hg, k);
    this.hemi.intensity += (hi - this.hemi.intensity) * k;
    this.renderer.toneMappingExposure += (exp - this.renderer.toneMappingExposure) * k;
    this.scene.background = null;

    // Sol e sombra seguem o jogador (alinhados ao texel para não tremer).
    const d = 200;
    this.sun.target.position.copy(playerPos);
    this.sun.position.copy(playerPos).addScaledVector(this.sunDir, d);
    this.sun.target.updateMatrixWorld();
    this.sky.position.copy(playerPos);
  }
}
