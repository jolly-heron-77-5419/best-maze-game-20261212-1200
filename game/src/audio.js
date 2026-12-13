// audio.js — tiny WebAudio sound kit. No audio files: every chime, thud and
// drip is synthesised, so the game stays a handful of static text files.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  /** Create/resume the context; must be called from a user gesture. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  /** One oscillator note with a soft exponential decay. */
  tone(freq, { type = 'sine', dur = 0.18, vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** Filtered noise burst, for stone scrapes and splashes. */
  noise({ dur = 0.2, vol = 0.15, freq = 800, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  step() { this.noise({ dur: 0.07, vol: 0.045, freq: 420 }); }
  bump() { this.tone(90, { type: 'triangle', dur: 0.1, vol: 0.12 }); }
  gem() { this.tone(1320, { dur: 0.16, vol: 0.16 }); this.tone(1980, { dur: 0.24, vol: 0.12, delay: 0.06 }); }
  key() { [660, 880, 1108].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.3, vol: 0.16, delay: i * 0.09 })); }
  heart() { this.tone(523, { dur: 0.22, vol: 0.16 }); this.tone(784, { dur: 0.34, vol: 0.16, delay: 0.1 }); }
  oil() { this.tone(392, { type: 'triangle', dur: 0.3, vol: 0.14, slideTo: 587 }); }
  scroll() { this.noise({ dur: 0.35, vol: 0.1, freq: 2400 }); this.tone(1046, { dur: 0.3, vol: 0.1, delay: 0.08 }); }
  hurt() { this.tone(220, { type: 'sawtooth', dur: 0.28, vol: 0.16, slideTo: 110 }); this.noise({ dur: 0.18, vol: 0.12, freq: 300 }); }
  trap() { this.noise({ dur: 0.14, vol: 0.2, freq: 3200 }); this.tone(156, { type: 'square', dur: 0.16, vol: 0.08 }); }
  locked() { this.tone(174, { type: 'square', dur: 0.14, vol: 0.09 }); this.tone(146, { type: 'square', dur: 0.2, vol: 0.09, delay: 0.12 }); }
  doorOpen() {
    this.noise({ dur: 0.9, vol: 0.16, freq: 180 });
    [392, 523, 659, 784].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.55, vol: 0.15, delay: 0.15 + i * 0.13 }));
  }
  sentinelNear() { this.tone(1180, { type: 'sine', dur: 0.5, vol: 0.05, slideTo: 940 }); }
  clear() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.6, vol: 0.16, delay: i * 0.14 })); }
  gameOver() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.7, vol: 0.16, delay: i * 0.22 })); }
  win() { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.8, vol: 0.16, delay: i * 0.16 })); }

  /** A low cave hum plus occasional water drips, while playing. */
  startAmbient() {
    if (!this.ctx || this.ambientNodes) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 54;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(gain.gain);
    osc.connect(gain).connect(this.master);
    osc.start();
    lfo.start();
    const drip = () => {
      if (!this.ambientNodes) return;
      this.tone(1400 + Math.random() * 900, { dur: 0.22, vol: 0.045, slideTo: 700 });
      this.ambientNodes.timer = setTimeout(drip, 2600 + Math.random() * 5200);
    };
    this.ambientNodes = { osc, lfo, gain, timer: setTimeout(drip, 1800) };
  }

  stopAmbient() {
    if (!this.ambientNodes) return;
    clearTimeout(this.ambientNodes.timer);
    try { this.ambientNodes.osc.stop(); this.ambientNodes.lfo.stop(); } catch { /* already stopped */ }
    this.ambientNodes = null;
  }
}
