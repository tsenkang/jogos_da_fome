/** Sons gerados no próprio navegador (sem arquivos): estalo do choque e zumbido do campo. */
export class AudioFx {
  constructor() {
    this.ctx = null;
    this.humGain = null;
  }

  /** Precisa de um gesto do usuário (clique) para o navegador liberar o áudio. */
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    // Zumbido contínuo (60 Hz + harmônicos), volume controlado pela distância.
    const g = (this.humGain = ctx.createGain());
    g.gain.value = 0;
    for (const [f, a] of [[60, 0.5], [120, 0.3], [181, 0.18]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = a;
      o.connect(og).connect(g); o.start();
    }
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    g.connect(lp).connect(ctx.destination);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setHum(v) {
    if (!this.humGain) return;
    this.humGain.gain.setTargetAtTime(v * v * 0.05, this.ctx.currentTime, 0.08);
  }

  /** Estalo elétrico: rajada de ruído filtrado + "pancada" grave. */
  zap() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(5200, t); bp.frequency.exponentialRampToValueAtTime(380, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 6; i++) g.gain.linearRampToValueAtTime(i % 2 ? 0.25 : 0.9, t + 0.02 + i * 0.045); // crepitar
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t); src.stop(t + 0.8);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.7, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.45);
  }

  /** Tiro de canhão (início dos jogos): estrondo grave + ruído. */
  cannon() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(24, t + 0.9);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1.4);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.8, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(lp).connect(ng).connect(ctx.destination); src.start(t); src.stop(t + 1);
  }

  /** Bipe da contagem regressiva. */
  beep(high = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = high ? 880 : 520;
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.3);
  }

  /** Pancada de soco: ruído abafado + "tum" grave. */
  hit(strength = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(lp).connect(g).connect(ctx.destination); src.start(t); src.stop(t + 0.16);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime((130 - 20 * (strength - 1)) * (0.9 + Math.random() * 0.2), t); o.frequency.exponentialRampToValueAtTime(40, t + 0.16);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.6 * strength, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.22);
  }

  /** Soco no ar (antes de acertar): sopro curto. */
  whoosh(strength = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(1800 * strength, t + 0.16);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(bp).connect(g).connect(ctx.destination); src.start(t); src.stop(t + 0.22);
  }

  /** Golpe bloqueado: pancada seca e mais aguda. */
  block(strength = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.09);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * Math.min(1.4, strength), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.14);
  }

  /** Passo: baque abafado na terra ou chapinhar na água. */
  step(surface = 'dirt', run = false) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = surface === 'water' ? 'bandpass' : 'lowpass';
    f.frequency.value = surface === 'water' ? 1400 + Math.random() * 700 : 260 + Math.random() * 160;
    const g = ctx.createGain(), v = (surface === 'water' ? 0.16 : 0.22) * (run ? 1.3 : 1);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (surface === 'water' ? 0.18 : 0.09));
    src.connect(f).connect(g).connect(ctx.destination); src.start(t, Math.random() * 0.5); src.stop(t + 0.2);
  }
}
