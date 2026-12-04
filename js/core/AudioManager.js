/**
 * 零依赖 Web Audio 程序化音效引擎
 * 内置同帧节流与经验连拾升调（经典割草爽感核心之一）
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastPlayTime = new Map();
    this.gemStreak = 0;
    this.lastGemTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _canPlay(key, cooldownMs) {
    if (this.muted || !this.ctx) return false;
    const now = performance.now();
    const prev = this.lastPlayTime.get(key) || 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayTime.set(key, now);
    return true;
  }

  _tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.1, gain = 0.1, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playGem() {
    if (!this._canPlay('gem', 45)) return;
    const now = performance.now();
    if (now - this.lastGemTime < 350) {
      this.gemStreak = Math.min(12, this.gemStreak + 1);
    } else {
      this.gemStreak = 0;
    }
    this.lastGemTime = now;
    const baseFreq = 580 * Math.pow(1.055, this.gemStreak);
    this._tone({ type: 'triangle', freq: baseFreq, endFreq: baseFreq * 1.25, duration: 0.08, gain: 0.07 });
  }

  playHit() {
    if (!this._canPlay('hit', 55)) return;
    this._tone({ type: 'square', freq: 190, endFreq: 85, duration: 0.055, gain: 0.045 });
  }

  playShoot() {
    if (!this._canPlay('shoot', 75)) return;
    this._tone({ type: 'sine', freq: 720, endFreq: 340, duration: 0.07, gain: 0.045 });
  }

  playThunder() {
    if (!this._canPlay('thunder', 120)) return;
    this._tone({ type: 'sawtooth', freq: 240, endFreq: 55, duration: 0.22, gain: 0.075 });
  }

  playPlayerHurt() {
    if (!this._canPlay('hurt', 180)) return;
    this._tone({ type: 'sawtooth', freq: 170, endFreq: 68, duration: 0.16, gain: 0.09 });
  }

  playLevelUp() {
    if (!this._canPlay('levelup', 200)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone({ type: 'triangle', freq: f, duration: 0.22, gain: 0.085, delay: idx * 0.065 });
    });
  }

  playEvolve() {
    if (!this._canPlay('evolve', 300)) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1318.5];
    notes.forEach((f, idx) => {
      this._tone({ type: 'sine', freq: f, duration: 0.35, gain: 0.1, delay: idx * 0.08 });
    });
  }

  playUltimate() {
    if (!this._canPlay('ult', 300)) return;
    this._tone({ type: 'triangle', freq: 330, endFreq: 880, duration: 0.42, gain: 0.11 });
    this._tone({ type: 'sine', freq: 660, endFreq: 1320, duration: 0.48, gain: 0.09, delay: 0.06 });
  }
}
