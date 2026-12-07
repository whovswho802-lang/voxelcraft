// -----------------------------------------------------------------------------
// Fully synthesized sound effects (no audio assets required).
// -----------------------------------------------------------------------------

import { clamp } from './utils.js';

export class AudioManager {
  constructor(volume = 0.55) {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.volume = volume;
    this.muted = false;
    this.lastTick = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const seconds = 1.0;
      const rate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, rate * seconds, rate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (e) {
      console.warn('Audio unavailable', e);
    }
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }

  _noise(duration, freq, gain, type = 'lowpass', q = 1) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  _tone(freq, duration, gain, type = 'sine', slideTo = null) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  click() {
    this.ensure();
    this._tone(620, 0.06, 0.08, 'square', 420);
  }

  digTick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.09) return;
    this.lastTick = now;
    this._noise(0.06, 500, 0.03);
  }

  breakBlock(def) {
    this.ensure();
    const name = def.name || '';
    if (/stone|ore|brick|glass|ice|obsidian|glowstone|clay|sandstone/.test(name)) {
      this._noise(0.18, 1100, 0.18);
      this._tone(180, 0.12, 0.06, 'square', 90);
    } else if (/log|plank|leaves|wool|pumpkin|cactus/.test(name)) {
      this._noise(0.15, 700, 0.16);
      this._tone(260, 0.1, 0.05, 'triangle', 180);
    } else {
      this._noise(0.12, 420, 0.16);
      this._tone(130, 0.09, 0.05, 'sine', 80);
    }
  }

  placeBlock(def) {
    this.ensure();
    this._noise(0.08, 650, 0.12);
    this._tone(320, 0.06, 0.035, 'square', 220);
    void def;
  }

  step() {
    this.ensure();
    this._noise(0.07, 380, 0.035);
  }

  jump() {
    this.ensure();
    this._tone(210, 0.08, 0.025, 'triangle', 300);
  }

  hurt() {
    this.ensure();
    this._tone(220, 0.22, 0.12, 'sawtooth', 90);
    this._noise(0.12, 800, 0.08, 'bandpass', 0.8);
  }

  death() {
    this.ensure();
    this._tone(300, 0.7, 0.14, 'sawtooth', 60);
  }

  eat() {
    this.ensure();
    this._noise(0.06, 900, 0.08, 'bandpass', 1.2);
    setTimeout(() => this._noise(0.08, 650, 0.07, 'bandpass', 1.2), 90);
  }

  splash() {
    this.ensure();
    this._noise(0.35, 600, 0.14, 'lowpass');
  }

  sleep() {
    this.ensure();
    this._noise(0.5, 300, 0.05);
    this._tone(160, 0.4, 0.02, 'sine');
  }

  animal(type) {
    this.ensure();
    if (type === 'cow') {
      this._tone(120, 0.5, 0.05, 'sawtooth', 95);
    } else if (type === 'pig') {
      this._tone(360, 0.18, 0.05, 'square', 220);
    } else if (type === 'sheep') {
      this._tone(300, 0.45, 0.04, 'sawtooth', 250);
    }
  }
}
