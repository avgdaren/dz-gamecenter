/**
 * 多层次 Web Audio 合成音效引擎 + 自适应 BGM 播放器
 * - 音效：噪声滤波 + 多泛音 + 随机音高微调，区分普通/暴击/爆炸/雷霆/暗影/圣光
 * - BGM：将 mp3/ogg 放入 assets/audio/ (bgm_battle.mp3 / bgm_boss.mp3 / bgm_lobby.mp3) 即自动加载并平滑切歌
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.lastPlayTime = new Map();
    this.gemStreak = 0;
    this.lastGemTime = 0;

    // BGM 播放器
    this.bgmTracks = new Map();
    this.currentBgmKey = null;
    this.currentAudio = null;
    this.bgmVolume = 0.42;
    this.bgmDucked = false;
    this._fadeTimers = new WeakMap();
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this._createNoiseBuffer(1.0);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.currentAudio && !this.muted && this.currentAudio.paused) {
      this.currentAudio.play().catch(() => {});
    }
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.currentAudio) {
      this.currentAudio.muted = this.muted;
      if (!this.muted && this.currentAudio.paused) {
        this.currentAudio.play().catch(() => {});
      }
    }
    return this.muted;
  }

  _getTargetBgmVolume() {
    return this.bgmDucked ? this.bgmVolume * 0.42 : this.bgmVolume;
  }

  _fadeAudio(audio, targetVol, durationMs = 800, pauseOnZero = false) {
    if (!audio) return;
    const prevTimer = this._fadeTimers.get(audio);
    if (prevTimer) clearInterval(prevTimer);

    const startVol = audio.volume;
    const steps = Math.max(1, Math.round(durationMs / 40));
    let step = 0;

    const timer = setInterval(() => {
      step += 1;
      const ratio = Math.min(1, step / steps);
      audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * ratio));
      if (ratio >= 1) {
        clearInterval(timer);
        this._fadeTimers.delete(audio);
        if (pauseOnZero && targetVol <= 0.001) {
          audio.pause();
          audio.currentTime = 0;
        }
      }
    }, 40);
    this._fadeTimers.set(audio, timer);
  }

  setBgmDucking(ducked) {
    this.bgmDucked = ducked;
    if (this.currentAudio && !this.currentAudio.paused) {
      this._fadeAudio(this.currentAudio, this._getTargetBgmVolume(), 260, false);
    }
  }

  /**
   * 平滑交叉淡入淡出切换 BGM（若对应文件尚未放入 assets/audio/，则平滑淡出当前曲目）
   */
  playBgm(key, fadeMs = 850) {
    const map = {
      lobby: './assets/audio/bgm_lobby.mp3',
      battle: './assets/audio/bgm_battle.mp3',
      boss: './assets/audio/bgm_boss.mp3',
    };
    const url = map[key];
    if (!url || this.currentBgmKey === key) return;

    const prevAudio = this.currentAudio;
    if (prevAudio) {
      this._fadeAudio(prevAudio, 0, fadeMs, true);
    }
    this.currentBgmKey = key;

    let audio = this.bgmTracks.get(key);
    if (!audio) {
      audio = new Audio(url);
      audio.loop = true;
      audio.volume = 0;
      audio.muted = this.muted;
      audio.onerror = () => {
        audio._missing = true;
      };
      this.bgmTracks.set(key, audio);
    }

    if (audio._missing) {
      this.currentAudio = null;
      return;
    }

    this.currentAudio = audio;
    audio.muted = this.muted;
    audio.currentTime = 0;
    audio.volume = 0;
    if (!this.muted) {
      audio.play()
        .then(() => this._fadeAudio(audio, this._getTargetBgmVolume(), fadeMs, false))
        .catch(() => {});
    }
  }

  stopBgm(fadeMs = 600) {
    if (this.currentAudio) {
      this._fadeAudio(this.currentAudio, 0, fadeMs, true);
      this.currentAudio = null;
    }
    this.currentBgmKey = null;
  }

  _canPlay(key, cooldownMs) {
    if (this.muted || !this.ctx) return false;
    const now = performance.now();
    const prev = this.lastPlayTime.get(key) || 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayTime.set(key, now);
    return true;
  }

  _randPitch(spread = 0.08) {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  _tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.1, gain = 0.08, delay = 0 }) {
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
    amp.gain.linearRampToValueAtTime(gain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise({ filterType = 'bandpass', freq = 1200, endFreq = null, q = 1.2, duration = 0.12, gain = 0.08, delay = 0 }) {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playGem() {
    if (!this._canPlay('gem', 42)) return;
    const now = performance.now();
    if (now - this.lastGemTime < 360) {
      this.gemStreak = Math.min(12, this.gemStreak + 1);
    } else {
      this.gemStreak = 0;
    }
    this.lastGemTime = now;
    const baseFreq = 600 * Math.pow(1.055, this.gemStreak);
    this._tone({ type: 'triangle', freq: baseFreq, endFreq: baseFreq * 1.28, duration: 0.085, gain: 0.06 });
    this._tone({ type: 'sine', freq: baseFreq * 2, duration: 0.06, gain: 0.025, delay: 0.01 });
  }

  playHit(isCrit = false) {
    if (!this._canPlay(isCrit ? 'crit' : 'hit', isCrit ? 48 : 52)) return;
    const p = this._randPitch(0.12);
    // 阻尼打击质感：短促低频冲击 + 高频微噪
    this._tone({ type: 'triangle', freq: 185 * p, endFreq: 58, duration: 0.06, gain: 0.06 });
    this._noise({ filterType: 'highpass', freq: 1800 * p, duration: 0.04, gain: 0.032 });
    if (isCrit) {
      // 暴击专属清脆晶鸣泛音
      this._tone({ type: 'sine', freq: 1260 * p, endFreq: 1880 * p, duration: 0.09, gain: 0.045 });
    }
  }

  playShoot(kind = 'feather') {
    if (!this._canPlay(`shoot_${kind}`, 70)) return;
    const p = this._randPitch(0.1);
    if (kind === 'abyss') {
      // 路西菲尔深渊黑羽：暗影破空撕裂声
      this._noise({ filterType: 'bandpass', freq: 1600 * p, endFreq: 420, q: 2.2, duration: 0.11, gain: 0.055 });
      this._tone({ type: 'sawtooth', freq: 340 * p, endFreq: 140, duration: 0.09, gain: 0.038 });
    } else if (kind === 'boomerang') {
      // 圣洁十字：风声呼啸
      this._noise({ filterType: 'bandpass', freq: 920 * p, endFreq: 1700 * p, q: 2.6, duration: 0.14, gain: 0.05 });
      this._tone({ type: 'triangle', freq: 520 * p, endFreq: 280, duration: 0.11, gain: 0.035 });
    } else if (kind === 'homing') {
      // 祷告光球：柔和星光魔法音
      this._tone({ type: 'sine', freq: 640 * p, endFreq: 980 * p, duration: 0.1, gain: 0.042 });
      this._tone({ type: 'triangle', freq: 1280 * p, endFreq: 860 * p, duration: 0.08, gain: 0.02, delay: 0.015 });
    } else {
      // 圣光羽刃：轻盈利刃破风 + 金色微鸣
      this._noise({ filterType: 'bandpass', freq: 2400 * p, endFreq: 900, q: 1.8, duration: 0.08, gain: 0.045 });
      this._tone({ type: 'sine', freq: 880 * p, endFreq: 460, duration: 0.075, gain: 0.04 });
    }
  }

  playThunder() {
    if (!this._canPlay('thunder', 110)) return;
    const p = this._randPitch(0.1);
    // 雷霆爆裂：瞬态电弧噼啪 + 厚重雷鸣滚落
    this._noise({ filterType: 'highpass', freq: 2600 * p, duration: 0.07, gain: 0.08 });
    this._noise({ filterType: 'lowpass', freq: 680 * p, endFreq: 120, q: 0.9, duration: 0.34, gain: 0.11, delay: 0.02 });
    this._tone({ type: 'sawtooth', freq: 150 * p, endFreq: 42, duration: 0.28, gain: 0.07 });
  }

  playExplosion(heavy = false) {
    if (!this._canPlay('explosion', 75)) return;
    const p = this._randPitch(0.1);
    const dur = heavy ? 0.36 : 0.2;
    this._tone({ type: 'sine', freq: (heavy ? 120 : 150) * p, endFreq: 30, duration: dur, gain: heavy ? 0.13 : 0.085 });
    this._noise({ filterType: 'lowpass', freq: (heavy ? 900 : 1200) * p, endFreq: 140, q: 0.8, duration: dur, gain: heavy ? 0.12 : 0.075 });
  }

  playShieldBlock() {
    if (!this._canPlay('shield', 150)) return;
    this._tone({ type: 'sine', freq: 980, endFreq: 1560, duration: 0.18, gain: 0.08 });
    this._tone({ type: 'triangle', freq: 1480, endFreq: 2100, duration: 0.22, gain: 0.05, delay: 0.03 });
  }

  playPlayerHurt() {
    if (!this._canPlay('hurt', 160)) return;
    this._tone({ type: 'sawtooth', freq: 175, endFreq: 58, duration: 0.2, gain: 0.1 });
    this._tone({ type: 'square', freq: 125, endFreq: 48, duration: 0.16, gain: 0.06, delay: 0.02 });
    this._noise({ filterType: 'lowpass', freq: 520, duration: 0.14, gain: 0.07 });
  }

  playLevelUp() {
    if (!this._canPlay('levelup', 200)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone({ type: 'triangle', freq: f, duration: 0.24, gain: 0.08, delay: idx * 0.06 });
    });
  }

  playEvolve() {
    if (!this._canPlay('evolve', 300)) return;
    const notes = [523.25, 659.25, 783.99, 987.77, 1318.5];
    notes.forEach((f, idx) => {
      this._tone({ type: 'sine', freq: f, duration: 0.38, gain: 0.095, delay: idx * 0.075 });
      this._tone({ type: 'triangle', freq: f * 0.5, duration: 0.35, gain: 0.045, delay: idx * 0.075 });
    });
  }

  playUltimate() {
    if (!this._canPlay('ult', 300)) return;
    this._noise({ filterType: 'bandpass', freq: 600, endFreq: 2600, q: 1.5, duration: 0.45, gain: 0.09 });
    this._tone({ type: 'triangle', freq: 330, endFreq: 880, duration: 0.45, gain: 0.11 });
    this._tone({ type: 'sine', freq: 660, endFreq: 1320, duration: 0.52, gain: 0.09, delay: 0.06 });
  }
}
