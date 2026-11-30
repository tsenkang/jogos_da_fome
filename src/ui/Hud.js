import { ARENA } from '../config/arena.js';
import { WORLD } from '../config/worldConfig.js';
import { BIOMES } from '../config/biomes.js';

/** Interface: vida, aviso do choque, flash da tela, minimapa e nome do bioma. */
export class Hud {
  constructor() {
    this.el = (id) => document.getElementById(id);
    this.flashEl = this.el('flash');
    this.msgEl = this.el('msg');
    this.fill = this.el('healthfill');
    this.biomeEl = this.el('biome');
    this.mini = this.el('minimap');
    this.mctx = this.mini.getContext('2d');
    this.hurtEl = this.el('hurt');
    this.hurtV = 0;
    this.flashV = 0;
    this.msgT = 0;
    this.lastBiome = -1;
  }

  setProgress(p, text) {
    this.el('loadbar').style.width = `${Math.round(p * 100)}%`;
    if (text) this.el('loadtxt').textContent = text;
  }

  hideLoading() { this.el('loading').style.display = 'none'; }
  /** Sem captura do mouse: arrasta para girar a câmera e o clique vira soco. */
  lockFailed() { this.el('click').textContent = 'Arraste com o mouse para girar a câmera · clique = soco · botão direito = cotovelada'; }
  setLocked(locked) { this.el('click').style.display = locked ? 'none' : ''; }
  setStamina(f, tired = false) { const e = this.el('staminafill'); e.style.width = `${Math.max(0, f) * 100}%`; e.style.background = tired ? '#d33a2c' : f < 0.25 ? '#e0803a' : '#7fd0e8'; }
  setWeapon(label) { const e = this.el('weapon'); e.textContent = label ? `ARMA: ${label}  ·  G solta` : ''; }
  /** Tela cinza com "VOCÊ MORREU" quando o jogador cai. */
  dead(on) { document.getElementById('game').style.filter = on ? 'grayscale(1) brightness(.75)' : ''; }
  setHealth(f) { this.fill.style.width = `${Math.max(0, f) * 100}%`; }
  /** Vinheta vermelha quando você apanha. */
  damage(v = 1) { this.hurtV = Math.min(1, Math.max(this.hurtV, 0.45 * v)); }
  flash(v) { this.flashV = Math.max(this.flashV, v); }
  /** Texto grande no meio (contagem regressiva). Vazio esconde. */
  count(t) { const e = this.el('count'); e.textContent = t; e.style.opacity = t ? 1 : 0; }
  /** Dica de ação perto do centro da tela ('' esconde). */
  prompt(t) { const e = this.el('prompt'); if (e.textContent !== t) { e.textContent = t; e.style.opacity = t ? 1 : 0; } }
  message(t) { this.msgEl.textContent = t; this.msgT = 1.6; }

  update(dt) {
    if (this.flashV > 0) { this.flashV = Math.max(0, this.flashV - dt * 2.2); this.flashEl.style.opacity = this.flashV; }
    if (this.hurtV > 0) { this.hurtV = Math.max(0, this.hurtV - dt * 1.6); this.hurtEl.style.opacity = this.hurtV; }
    if (this.msgT > 0) { this.msgT -= dt; this.msgEl.style.opacity = this.msgT > 0 ? Math.min(1, this.msgT * 3) : 0; }
  }

  setBiome(i) {
    if (i === this.lastBiome) return;
    this.lastBiome = i;
    this.biomeEl.textContent = BIOMES[i].name;
  }

  /** Pinta o mapa (norte em cima) uma vez: bioma + sombreado + água. */
  buildMinimap(terrain) {
    const N = 380, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    const R = ARENA.radius + 20;
    const cols = BIOMES.map((b) => [(b.ground.base >> 16) & 255, (b.ground.base >> 8) & 255, b.ground.base & 255]);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i / N - 0.5) * 2 * R, z = (j / N - 0.5) * 2 * R, k = (j * N + i) * 4;
      const h = terrain.heightAt(x, z);
      let r, gr, b;
      if (h < -0.05) { const t = Math.min(1, -h / 6); r = 70 - 40 * t; gr = 140 - 60 * t; b = 190 - 40 * t; }
      else {
        const col = cols[terrain.dominantBiome(x, z)];
        const shade = 0.75 + 0.5 * Math.min(1, terrain.slopeAt(x, z)) * 0 + (terrain.heightAt(x + 4, z + 4) - h) * 0.12;
        r = col[0] * shade; gr = col[1] * shade; b = col[2] * shade;
        if (h > 135) { r = gr = b = 235; }
      }
      img.data[k] = r; img.data[k + 1] = gr; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.base = c;
    this.mapR = R;
  }

  drawMinimap(pos, yaw) {
    if (!this.base) return;
    const g = this.mctx, S = this.mini.width;
    g.clearRect(0, 0, S, S);
    g.drawImage(this.base, 0, 0, S, S);
    if (ARENA.showOnMinimap) {
      g.strokeStyle = 'rgba(255,90,70,.9)'; g.lineWidth = 3; g.setLineDash([10, 8]);
      g.beginPath(); g.arc(S / 2, S / 2, (ARENA.radius / this.mapR) * (S / 2), 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    const px = (pos.x / this.mapR / 2 + 0.5) * S, pz = (pos.z / this.mapR / 2 + 0.5) * S;
    g.save(); g.translate(px, pz); g.rotate(-yaw);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 11); g.lineTo(-8, -8); g.lineTo(0, -3); g.lineTo(8, -8); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
