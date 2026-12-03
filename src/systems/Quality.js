import * as THREE from 'three';
import { RENDER } from '../config/worldConfig.js';

/**
 * Modos de qualidade gráfica (tecla O): resolução de renderização, sombras, alcance de visão e frequência do
 * minimapa. "Auto" mede o FPS e baixa o modo sozinho quando o jogo trava (e sobe de volta uma vez se sobrar).
 */
export const MODES = {
  leve: { label: 'Muito leve', ratio: 0.55, shadows: false, shadowSize: 0, shadowRange: 0, far: 500, miniEvery: 6 },
  baixo: { label: 'Baixo', ratio: 0.75, shadows: false, shadowSize: 0, shadowRange: 0, far: 900, miniEvery: 3 },
  medio: { label: 'Médio', ratio: 1, shadows: true, shadowSize: 1024, shadowRange: 45, far: 1600, miniEvery: 2 },
  alto: { label: 'Alto', ratio: 1.5, shadows: true, shadowSize: RENDER.shadowMapSize, shadowRange: RENDER.shadowRange, far: RENDER.far, miniEvery: 1 },
};
const ORDER = ['leve', 'baixo', 'medio', 'alto'];
const CYCLE = ['auto', ...ORDER];
const KEY = 'jogos-da-fome:qualidade';

export class Quality {
  constructor({ renderer, scene, camera, env, hud }) {
    Object.assign(this, { renderer, scene, camera, env, hud });
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* sem armazenamento: começa no automático */ }
    this.choice = CYCLE.includes(saved) ? saved : 'auto';
    this.level = this.choice === 'auto' ? 'medio' : this.choice;
    this.frames = 0; this.acc = 0; this.fps = 60; this.slowT = 0; this.fastT = 0; this.raised = false; this.cooldown = 3;
    this.frameNo = 0;
    this.el = document.createElement('div');
    this.el.id = 'quality';
    Object.assign(this.el.style, { position: 'fixed', top: '10px', left: '50%', transform: 'translateX(-50%)', zIndex: 20, font: '12px system-ui,sans-serif', color: '#fff', background: '#0008', padding: '4px 10px', borderRadius: '6px', cursor: 'pointer', userSelect: 'none', textShadow: '0 1px 2px #000' });
    this.el.title = 'Clique ou aperte O para trocar a qualidade gráfica';
    this.el.addEventListener('click', (e) => { e.stopPropagation(); this.next(); });
    document.body.appendChild(this.el);
    this.apply();
  }

  get mode() { return MODES[this.level]; }

  /** Próximo modo (tecla O / clique): Auto → Muito leve → Baixo → Médio → Alto → Auto. */
  next() {
    this.choice = CYCLE[(CYCLE.indexOf(this.choice) + 1) % CYCLE.length];
    try { localStorage.setItem(KEY, this.choice); } catch { /* ignora */ }
    if (this.choice !== 'auto') this.level = this.choice;
    this.raised = false; this.cooldown = 3;
    this.apply();
    this.hud?.message?.(`GRÁFICOS: ${this.choice === 'auto' ? 'AUTO' : MODES[this.level].label.toUpperCase()}`);
  }

  apply() {
    const m = this.mode, r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, m.ratio));
    r.setSize(innerWidth, innerHeight, false);
    const sun = this.env?.sun;
    const had = r.shadowMap.enabled;
    r.shadowMap.enabled = m.shadows;
    if (sun) {
      sun.castShadow = m.shadows;
      if (m.shadows) {
        if (sun.shadow.mapSize.x !== m.shadowSize) { sun.shadow.mapSize.set(m.shadowSize, m.shadowSize); sun.shadow.map?.dispose(); sun.shadow.map = null; }
        const c = sun.shadow.camera; c.left = c.bottom = -m.shadowRange; c.right = c.top = m.shadowRange; c.updateProjectionMatrix();
      }
    }
    // ligar/desligar sombras muda os shaders: os materiais precisam recompilar uma vez
    if (had !== m.shadows) this.scene.traverse((o) => { for (const mat of [].concat(o.material ?? [])) mat.needsUpdate = true; });
    this.camera.far = m.far; this.camera.updateProjectionMatrix();
    this.label();
  }

  label() {
    const name = this.choice === 'auto' ? `Auto (${this.mode.label})` : this.mode.label;
    this.el.textContent = `Gráficos: ${name} · ${Math.round(this.fps)} FPS · O troca`;
  }

  /** Chamar a cada quadro com o dt real (sem o hit-stop). Devolve se o minimapa deve ser redesenhado neste quadro. */
  update(dt) {
    this.frameNo++;
    this.frames++; this.acc += dt;
    if (this.acc >= 0.5) { this.fps = this.frames / this.acc; this.frames = 0; this.acc = 0; this.label(); this.auto(0.5); }
    return this.frameNo % this.mode.miniEvery === 0;
  }

  auto(step) {
    if (this.choice !== 'auto') return;
    if ((this.cooldown -= step) > 0) return; // espera o novo modo assentar antes de julgar de novo
    const i = ORDER.indexOf(this.level);
    if (this.fps < 40) { this.slowT += step; this.fastT = 0; } else if (this.fps > 57) { this.fastT += step; this.slowT = 0; } else { this.slowT = 0; this.fastT = 0; }
    if (this.slowT >= 2 && i > 0) { this.level = ORDER[i - 1]; this.slowT = 0; this.cooldown = 3; this.apply(); }
    else if (this.fastT >= 12 && !this.raised && i < ORDER.length - 1) { this.level = ORDER[i + 1]; this.raised = true; this.fastT = 0; this.cooldown = 3; this.apply(); }
  }
}
