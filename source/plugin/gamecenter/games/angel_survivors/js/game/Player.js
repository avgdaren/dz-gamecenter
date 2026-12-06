import { PASSIVES } from '../data/passives.js';

export class Player {
  constructor(character, talentLevels = {}, charStar = 1, equippedStigmata = []) {
    this.character = character;
    this.talentLevels = talentLevels;
    this.charStar = charStar;
    this.stigmata = new Set(equippedStigmata);

    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.facingX = 1;
    this.facingY = 0;
    this.radius = 16;

    this.level = 1;
    this.exp = 0;
    this.nextExp = 18;

    this.passives = new Map();

    // 觉醒（羽翼解放）状态
    this.ultEnergy = 0;
    this.ultActiveTimer = 0;
    this.ultPulseTimer = 0;

    // 圣光壁垒护盾与濒死护佑
    this.shieldActive = this.stigmata.has('aegis_shield');
    this.shieldCooldown = 0;
    this.revivesLeft = character.id === 'raphael' && charStar >= 3 ? 1 : 0;

    // 受伤与无敌帧
    this.invulnTimer = 0;
    this.hurtFlashTimer = 0;
    this.animTime = 0;

    this.stats = this._computeStats();
    this.hp = this.stats.maxHp;
  }

  hasStigma(id) {
    return this.stigmata.has(id);
  }

  _computeStats() {
    const base = this.character.stats;
    const t = this.talentLevels;
    const extraStars = Math.max(0, this.charStar - 1);

    let maxHp = (base.maxHp + (t.maxHp || 0) * 18) * (1 + extraStars * 0.08);
    let moveSpeed = base.moveSpeed * (1 + (t.moveSpeed || 0) * 0.04);
    let might = base.might + (t.might || 0) * 0.07 + extraStars * 0.06;
    let cooldown = base.cooldown + (t.cooldown || 0) * -0.035;
    let area = base.area;
    let pickupRange = base.pickupRange * (1 + (t.pickup || 0) * 0.16);
    let critChance = base.critChance;
    let critMult = this.character.id === 'michael' && this.charStar >= 3 ? 2.05 : 1.75;
    if (this.character.id === 'gabriel' && this.charStar >= 3) {
      moveSpeed *= 1.12;
      pickupRange *= 1.3;
    }
    if (this.character.id === 'lucifer' && this.charStar >= 3) {
      critChance += 0.1;
      critMult = 1.95;
    }
    let hpRegen = this.character.id === 'raphael' && this.charStar >= 3 ? 0.65 : 0.25;
    let expMult = 1.0;
    let featherMult = 1 + (t.greed || 0) * 0.12;
    let ultChargeMult = 1.0;

    // 圣痕常驻加成
    if (this.hasStigma('gale_pact')) {
      moveSpeed *= 1.12;
      cooldown -= 0.08;
    }
    if (this.hasStigma('revelation_tome')) {
      expMult += 0.22;
    }
    if (this.hasStigma('judgement_echo')) {
      ultChargeMult = 1.35;
    }
    if (this.hasStigma('seraph_greed')) {
      featherMult *= 1.35;
    }

    for (const [id, lv] of this.passives.entries()) {
      const p = PASSIVES[id];
      if (!p) continue;
      if (p.statKey === 'cooldown') cooldown += p.perLevel * lv;
      if (p.statKey === 'area') area += p.perLevel * lv;
      if (p.statKey === 'maxHp') {
        maxHp += p.perLevel * lv;
        hpRegen += (p.regenPerLevel || 0) * lv;
      }
      if (p.statKey === 'might') might += p.perLevel * lv;
      if (p.statKey === 'moveSpeedPct') {
        moveSpeed *= 1 + p.perLevel * lv;
        pickupRange *= 1 + (p.pickupPerLevel || 0) * lv;
      }
      if (p.statKey === 'critChance') {
        critChance += p.perLevel * lv;
        expMult += (p.expPerLevel || 0) * lv;
      }
    }

    // 觉醒期间强化
    if (this.ultActiveTimer > 0) {
      if (this.character.id === 'seraphina') {
        cooldown *= 0.55;
        moveSpeed *= 1.18;
      } else if (this.character.id === 'michael') {
        critChance += 0.45;
        might *= 1.35;
      } else if (this.character.id === 'raphael') {
        moveSpeed *= 1.15;
        if (this.charStar >= 5) {
          might *= 1.3;
          cooldown *= 0.8;
        }
      } else if (this.character.id === 'gabriel') {
        moveSpeed *= 1.35;
        cooldown *= this.charStar >= 5 ? 0.55 : 0.72;
      } else if (this.character.id === 'lucifer') {
        might *= 1.45;
        critChance += 0.25;
      }
    }

    return {
      maxHp: Math.round(maxHp),
      moveSpeed,
      might,
      cooldown: Math.max(0.32, cooldown),
      area,
      pickupRange,
      critChance: Math.min(0.88, critChance),
      critMult,
      hpRegen,
      expMult,
      featherMult,
      ultChargeMult,
    };
  }

  getDynamicCombatMods() {
    let mightMult = 1.0;
    let bonusCrit = 0;
    if (this.hasStigma('fervor_hymn') && this.hp < this.stats.maxHp * 0.6) {
      mightMult *= 1.28;
      bonusCrit += 0.15;
    }
    return { mightMult, bonusCrit };
  }

  recalcStats() {
    const prevMax = this.stats.maxHp;
    this.stats = this._computeStats();
    if (this.stats.maxHp > prevMax) {
      this.hp += this.stats.maxHp - prevMax;
    }
    this.hp = Math.min(this.hp, this.stats.maxHp);
  }

  addPassive(passiveId) {
    const lv = this.passives.get(passiveId) || 0;
    this.passives.set(passiveId, lv + 1);
    this.recalcStats();
  }

  update(dt, moveVec) {
    this.animTime += dt;

    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer -= dt;

    // 圣光壁垒护盾冷却刷新
    if (this.hasStigma('aegis_shield') && !this.shieldActive) {
      this.shieldCooldown -= dt;
      if (this.shieldCooldown <= 0) {
        this.shieldActive = true;
      }
    }

    const wasUlt = this.ultActiveTimer > 0;
    if (this.ultActiveTimer > 0) {
      this.ultActiveTimer -= dt;
      if (this.ultActiveTimer <= 0) {
        this.ultActiveTimer = 0;
        if (wasUlt) this.recalcStats();
      }
    }

    if (this.hp < this.stats.maxHp && this.stats.hpRegen > 0) {
      this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.hpRegen * dt);
    }

    this.vx = moveVec.x * this.stats.moveSpeed;
    this.vy = moveVec.y * this.stats.moveSpeed;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (Math.hypot(moveVec.x, moveVec.y) > 0.1) {
      const len = Math.hypot(moveVec.x, moveVec.y);
      this.facingX = moveVec.x / len;
      this.facingY = moveVec.y / len;
    }
  }

  /**
   * 返回结果：'blocked'（护盾格挡）| 'revived'（濒死护佑）| 'damaged' | 'ignored'
   */
  takeDamage(amount) {
    if (this.invulnTimer > 0) return 'ignored';
    if (this.ultActiveTimer > 0 && this.character.id === 'raphael') return 'ignored';

    if (this.shieldActive) {
      this.shieldActive = false;
      this.shieldCooldown = 22;
      this.invulnTimer = 0.6;
      return 'blocked';
    }

    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0 && this.revivesLeft > 0) {
      this.revivesLeft -= 1;
      this.hp = Math.round(this.stats.maxHp * 0.35);
      this.invulnTimer = 1.8;
      return 'revived';
    }

    this.invulnTimer = 0.42;
    this.hurtFlashTimer = 0.18;
    return 'damaged';
  }

  heal(amount) {
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  addUltEnergy(amount) {
    if (this.ultActiveTimer > 0) return;
    this.ultEnergy = Math.min(100, this.ultEnergy + amount * this.stats.ultChargeMult);
  }

  canActivateUlt() {
    return this.ultEnergy >= 100 && this.ultActiveTimer <= 0;
  }

  getUltDuration() {
    let dur = this.character.ultimate.duration;
    if (this.character.id === 'seraphina' && this.charStar >= 5) {
      dur += 2;
    }
    return dur;
  }

  activateUlt() {
    if (!this.canActivateUlt()) return false;
    this.ultEnergy = 0;
    this.ultActiveTimer = this.getUltDuration();
    this.ultPulseTimer = 0;
    if (this.character.id === 'raphael') {
      this.heal(this.stats.maxHp * 0.5);
    }
    this.recalcStats();
    return true;
  }

  gainExp(rawAmount) {
    this.exp += rawAmount * this.stats.expMult;
    let leveledUp = false;
    while (this.exp >= this.nextExp) {
      this.exp -= this.nextExp;
      this.level += 1;
      this.nextExp = Math.round(18 + this.level * 12 + Math.pow(this.level, 1.48) * 3.2);
      leveledUp = true;
    }
    return leveledUp;
  }
}
