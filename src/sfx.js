export class SFX {
  constructor() {
    this.ctx = null;
    this.last = {};
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  _ok(key, gap) {
    if (!this.ctx) return false;
    const t = this.ctx.currentTime;
    if (this.last[key] && t - this.last[key] < gap) return false;
    this.last[key] = t;
    return true;
  }

  _noise(dur) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  splat() {
    if (!this._ok('splat', 0.042)) return;
    const t = this.ctx.currentTime;
    // Juicy wet burst pop
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(195 + Math.random() * 90, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.065);
    og.gain.setValueAtTime(0.22, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(og).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.075);

    // Wet liquid squelch spray
    const n = this.ctx.createBufferSource();
    n.buffer = this._noise(0.11);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980 + Math.random() * 520, t);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.10);
    bp.Q.value = 2.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.20, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    n.connect(bp).connect(g).connect(this.ctx.destination);
    n.start(t);
  }

  build() {
    if (!this._ok('build', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(190, t);
    o.frequency.setValueAtTime(360, t + 0.06);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.17);
  }

  launchpad() {
    if (!this._ok('pad', 0.08)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(680, t + 0.18);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.23);
  }

  grind() {
    if (!this._ok('grind', 0.075)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(88 + Math.random() * 55, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.08);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.1);
    this.splat();
  }

  gatling() {
    if (!this._ok('gat', 0.05)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(290 + Math.random() * 45, t);
    o.frequency.exponentialRampToValueAtTime(72, t + 0.045);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.055);
  }

  tesla() {
    if (!this._ok('tesla', 0.1)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.setValueAtTime(1650, t); o.frequency.exponentialRampToValueAtTime(98, t + 0.25);
    o2.frequency.setValueAtTime(820, t); o2.frequency.exponentialRampToValueAtTime(60, t + 0.27);
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g); o2.connect(g); g.connect(this.ctx.destination);
    o.start(t); o2.start(t); o.stop(t + 0.29); o2.stop(t + 0.29);
  }

  boom(pow = 1) {
    if (!this._ok('boom', 0.06)) return;
    const t = this.ctx.currentTime, dur = Math.min(1.6, 0.36 * pow);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(20, t + dur);
    g.gain.setValueAtTime(Math.min(0.36, 0.18 * pow), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);

    const n = this.ctx.createBufferSource(), lp = this.ctx.createBiquadFilter(), ng = this.ctx.createGain();
    n.buffer = this._noise(dur);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(880, t); lp.frequency.exponentialRampToValueAtTime(110, t + dur);
    ng.gain.setValueAtTime(Math.min(0.28, 0.17 * pow), t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(lp).connect(ng).connect(this.ctx.destination);
    n.start(t);
  }

  nuke() {
    this.boom(3.8);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), lp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(58, t); o.frequency.exponentialRampToValueAtTime(15, t + 2.0);
    lp.type = 'lowpass'; lp.frequency.value = 180;
    g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.05);
    o.connect(lp).connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 2.1);
  }

  jet() {
    if (!this._ok('jet', 0.2)) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource(), bp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this._noise(1.0);
    bp.type = 'bandpass'; bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(1450, t + 0.42);
    bp.frequency.exponentialRampToValueAtTime(220, t + 0.98);
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.36);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    n.connect(bp).connect(g).connect(this.ctx.destination);
    n.start(t);
  }

  laser() {
    if (!this._ok('laser', 0.08)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(230 + Math.random() * 55, t);
    o.frequency.exponentialRampToValueAtTime(92, t + 0.1);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + 0.12);
  }

  swords() {
    if (!this._ok('swords', 0.1)) return;
    const t = this.ctx.currentTime;
    [784, 1174, 1568].forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.03);
      o.frequency.exponentialRampToValueAtTime(f * 1.12, t + i * 0.03 + 0.3);
      g.gain.setValueAtTime(0.08, t + i * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.03 + 0.34);
      o.connect(g).connect(this.ctx.destination);
      o.start(t + i * 0.03); o.stop(t + i * 0.03 + 0.35);
    });
    this.boom(1.3);
  }

  roar() {
    if (!this._ok('roar', 0.25)) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), lp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.85);
    o2.frequency.setValueAtTime(102, t); o2.frequency.exponentialRampToValueAtTime(28, t + 0.85);
    lp.type = 'lowpass'; lp.frequency.value = 500;
    g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(this.ctx.destination);
    o.start(t); o2.start(t); o.stop(t + 0.95); o2.stop(t + 0.95);
  }
}
