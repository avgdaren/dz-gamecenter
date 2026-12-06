import { MAX_CHAR_STAR, STAR_UPGRADE_COSTS } from '../data/characters.js';
import { MAX_EQUIPPED_STIGMATA } from '../data/stigmata.js';

const STORAGE_KEY = 'angel_survivors_save_v1';

const DEFAULT_SAVE = {
  feathers: 0,
  unlockedChars: ['seraphina'],
  charStars: { seraphina: 1 },
  unlockedStigmata: ['aegis_shield', 'radiant_blast'],
  equippedStigmata: ['aegis_shield', 'radiant_blast'],
  talents: {},
  localRanks: [],
  hasSeenGuide: false,
};

export class StorageAdapter {
  constructor() {
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_SAVE),
        ...parsed,
        unlockedChars: Array.from(new Set(['seraphina', ...(parsed.unlockedChars || [])])),
        charStars: { seraphina: 1, ...(parsed.charStars || {}) },
        unlockedStigmata: Array.from(
          new Set(['aegis_shield', 'radiant_blast', ...(parsed.unlockedStigmata || [])])
        ),
        equippedStigmata: Array.isArray(parsed.equippedStigmata)
          ? parsed.equippedStigmata.slice(0, MAX_EQUIPPED_STIGMATA)
          : ['aegis_shield', 'radiant_blast'],
        talents: parsed.talents || {},
        localRanks: Array.isArray(parsed.localRanks) ? parsed.localRanks : [],
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // 忽略无痕模式或配额异常
    }
  }

  addFeathers(amount) {
    this.data.feathers = Math.max(0, (this.data.feathers || 0) + amount);
    this.save();
  }

  spendFeathers(cost) {
    if (this.data.feathers < cost) return false;
    this.data.feathers -= cost;
    this.save();
    return true;
  }

  unlockCharacter(charId, cost) {
    if (this.data.unlockedChars.includes(charId)) return true;
    if (!this.spendFeathers(cost)) return false;
    this.data.unlockedChars.push(charId);
    this.data.charStars[charId] = 1;
    this.save();
    return true;
  }

  getCharStar(charId) {
    return this.data.charStars[charId] || 1;
  }

  upgradeCharStar(charId) {
    if (!this.data.unlockedChars.includes(charId)) return { ok: false, reason: 'locked' };
    const star = this.getCharStar(charId);
    if (star >= MAX_CHAR_STAR) return { ok: false, reason: 'max' };
    const cost = STAR_UPGRADE_COSTS[star];
    if (!this.spendFeathers(cost)) return { ok: false, reason: 'feathers', cost };
    this.data.charStars[charId] = star + 1;
    this.save();
    return { ok: true, star: star + 1 };
  }

  unlockStigma(stigmaId, cost) {
    if (this.data.unlockedStigmata.includes(stigmaId)) return true;
    if (!this.spendFeathers(cost)) return false;
    this.data.unlockedStigmata.push(stigmaId);
    this.save();
    return true;
  }

  toggleEquipStigma(stigmaId) {
    if (!this.data.unlockedStigmata.includes(stigmaId)) return false;
    const idx = this.data.equippedStigmata.indexOf(stigmaId);
    if (idx >= 0) {
      this.data.equippedStigmata.splice(idx, 1);
      this.save();
      return true;
    }
    if (this.data.equippedStigmata.length >= MAX_EQUIPPED_STIGMATA) {
      return false;
    }
    this.data.equippedStigmata.push(stigmaId);
    this.save();
    return true;
  }

  recordRun(entry) {
    this.data.localRanks.push(entry);
    this.data.localRanks.sort((a, b) => b.score - a.score || b.elapsed - a.elapsed);
    this.data.localRanks = this.data.localRanks.slice(0, 20);
    this.save();
  }

  markGuideSeen() {
    this.data.hasSeenGuide = true;
    this.save();
  }
}
