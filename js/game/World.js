import { SpatialGrid } from '../core/SpatialGrid.js';
import { ENEMIES, getModeById } from '../data/enemies.js';
import { WEAPONS } from '../data/weapons.js';
import { Player } from './Player.js';
import { WeaponSystem } from './WeaponSystem.js';

let nextEnemyUid = 1;

export class World {
  constructor({ character, stage, modeId = 'standard', talentLevels, charStar = 1, equippedStigmata = [], bus, audio }) {
    this.character = character;
    this.stage = stage;
    this.mode = getModeById(modeId);
    this.durationSec = this.mode.durationSec;
    this.charStar = charStar;
    this.equippedStigmata = [...equippedStigmata];
    this.bus = bus;
    this.audio = audio;

    this.player = new Player(character, talentLevels, charStar, equippedStigmata);
    this.weapons = new WeaponSystem(this);
    this.weapons.addWeapon(character.startWeapon);
    // 塞拉菲娜 3★ 质变：开局初始武器直接 LV.2
    if (character.id === 'seraphina' && charStar >= 3) {
      this.weapons.addWeapon(character.startWeapon);
    }

    this.grid = new SpatialGrid(128);
    this._queryBuf = [];

    this.elapsed = 0;
    this.kills = 0;
    this.runFeathers = 0;
    this.totalDamage = 0;
    this.rerollsLeft = 1 + (talentLevels.reroll || 0) + (this.player.hasStigma('revelation_tome') ? 1 : 0);
    this.isFinished = false;
    this.victory = false;

    this.enemies = [];
    this.projectiles = [];
    this.enemyProjectiles = []; // 敌方弹幕（需走位躲避）
    this.hazards = []; // 地面红圈预警（自爆/Boss天罚）
    this.gems = [];
    this.pickups = [];
    this.candles = [];
    this.particles = [];
    this.damageTexts = [];
    this.effects = [];

    this.spawnTimer = 0.5;
    this.candleTimer = 15;
    this.triggeredElites = new Set();
    this.triggeredRings = new Set();
    this.bossWarningTriggered = false;
    this.bossSpawned = false;
    this.activeBoss = null;
    this.currentWaveLabel = stage.waves[0]?.label || '第 1 波';

    // 服务端防绕过遥测：Boss 战证据链 + 30 秒时间轴心跳快照
    this.bossTelemetry = {
      maxHp: 0,
      damageDealt: 0,
      spawnAt: 0,
      phase2At: 0,
      killAt: 0,
    };
    this.timeline = [];
    this._nextSnapshotAt = 30;

    this.camera = { x: 0, y: 0, shake: 0 };

    // 开局少量接敌，温和起步
    this._spawnPack(3);
  }

  get progress() {
    return Math.min(1.25, this.elapsed / this.durationSec);
  }

  shakeCamera(amount) {
    this.camera.shake = Math.max(this.camera.shake, amount);
  }

  spawnProjectile(p) {
    p.hitSet = new Set();
    this.projectiles.push(p);
  }

  spawnEnemyProjectile(p) {
    if (this.enemyProjectiles.length > 140) return;
    this.enemyProjectiles.push(p);
  }

  spawnHazard(h) {
    this.hazards.push(h);
  }

  addVisualEffect(fx) {
    this.effects.push(fx);
  }

  spawnParticles(x, y, color, count = 6, speed = 110) {
    if (this.particles.length > 260) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.7);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
      });
    }
  }

  spawnDamageText(x, y, value, isCrit = false, customColor = null) {
    if (this.damageTexts.length > 75) return;
    this.damageTexts.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y - 10,
      vy: -42,
      text: String(value),
      isCrit,
      color: customColor || (isCrit ? '#ffe57a' : '#ffffff'),
      life: 0.58,
      maxLife: 0.58,
    });
  }

  triggerUltimate() {
    if (!this.player.activateUlt()) return false;
    this.audio.playUltimate();
    this.shakeCamera(8);
    this.bus.emit('ultimate_cutin', {
      character: this.character,
    });

    // 战略翻盘价值：释放羽翼解放瞬间清空周围 240px 敌方弹幕
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      if (Math.hypot(ep.x - this.player.x, ep.y - this.player.y) <= 240) {
        this.spawnParticles(ep.x, ep.y, '#fff2b0', 3, 70);
        this.enemyProjectiles.splice(i, 1);
      }
    }

    if (this.character.id === 'michael') {
      const waveRadius = this.charStar >= 5 ? 495 : 380;
      this.addVisualEffect({
        kind: 'shockwave',
        x: this.player.x,
        y: this.player.y,
        radius: waveRadius,
        color: '#7ce8ff',
        life: 0.55,
        maxLife: 0.55,
      });
      const near = this.getEnemiesInRadius(this.player.x, this.player.y, waveRadius);
      for (const e of near) {
        this.damageEnemy(e, Math.round(240 * this.player.stats.might), true, 'ultimate', 160);
      }
      // 米迦勒 5★ 质变：额外降下 4 道圣雷
      if (this.charStar >= 5) {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI * 2) / 4 + Math.random();
          const tx = this.player.x + Math.cos(a) * 180;
          const ty = this.player.y + Math.sin(a) * 180;
          this.addVisualEffect({ kind: 'thunder', x: tx, y: ty, radius: 130, color: '#7ce8ff', life: 0.34, maxLife: 0.34 });
          const hits = this.getEnemiesInRadius(tx, ty, 130);
          for (const e of hits) {
            this.damageEnemy(e, Math.round(180 * this.player.stats.might), true, 'ultimate', 60);
          }
        }
      }
    } else if (this.character.id === 'lucifer') {
      // 路西菲尔觉醒：全屏暗影风暴 + 吸取全图圣晶
      for (const g of this.gems) g.magnetized = true;
      const blastMult = this.charStar >= 5 ? 2.0 : 1.0;
      this.addVisualEffect({
        kind: 'shockwave',
        x: this.player.x,
        y: this.player.y,
        radius: 420,
        color: '#d47cff',
        life: 0.55,
        maxLife: 0.55,
      });
      const near = this.getEnemiesInRadius(this.player.x, this.player.y, 420);
      for (const e of near) {
        this.damageEnemy(e, Math.round(210 * blastMult * this.player.stats.might), true, 'ultimate', 140);
      }
    }
    return true;
  }

  update(dt, moveVec) {
    if (this.isFinished) return;

    this.elapsed += dt;
    this.player.update(dt, moveVec);

    // 每 30 秒记录一次单调递增时间轴快照（用于 verify.php 校验）
    if (this.elapsed >= this._nextSnapshotAt) {
      this.timeline.push({
        t: Math.round(this.elapsed),
        k: this.kills,
        lv: this.player.level,
        d: Math.round(this.totalDamage),
      });
      this._nextSnapshotAt += 30;
    }

    // 觉醒持续效果
    if (this.player.ultActiveTimer > 0) {
      this.player.ultPulseTimer -= dt;
      if (this.player.ultPulseTimer <= 0) {
        if (this.character.id === 'seraphina') {
          this.player.ultPulseTimer = 0.28;
          const rays = this.charStar >= 5 ? 12 : 8;
          for (let i = 0; i < rays; i++) {
            const a = (i * Math.PI * 2) / rays + this.elapsed * 2;
            this.spawnProjectile({
              weaponId: 'feather_blade',
              kind: 'feather',
              x: this.player.x,
              y: this.player.y,
              vx: Math.cos(a) * 620,
              vy: Math.sin(a) * 620,
              angle: a,
              damage: Math.round(42 * this.player.stats.might),
              isCrit: true,
              radius: 13,
              pierce: 4,
              life: 1.0,
              color: '#fff2b0',
              isEvolved: true,
            });
          }
        } else if (this.character.id === 'raphael') {
          this.player.ultPulseTimer = 0.38;
          this.addVisualEffect({
            kind: 'shockwave',
            x: this.player.x,
            y: this.player.y,
            radius: 210,
            color: '#7ef7c5',
            life: 0.32,
            maxLife: 0.32,
          });
          const near = this.getEnemiesInRadius(this.player.x, this.player.y, 210);
          for (const e of near) {
            this.damageEnemy(e, Math.round(40 * this.player.stats.might), false, 'ultimate', 180);
          }
        } else if (this.character.id === 'gabriel') {
          this.player.ultPulseTimer = 0.32;
          this.addVisualEffect({
            kind: 'shockwave',
            x: this.player.x,
            y: this.player.y,
            radius: 190,
            color: '#90f2ff',
            life: 0.28,
            maxLife: 0.28,
          });
          const near = this.getEnemiesInRadius(this.player.x, this.player.y, 190);
          for (const e of near) {
            this.damageEnemy(e, Math.round(48 * this.player.stats.might), false, 'ultimate', 190);
          }
        } else {
          this.player.ultPulseTimer = 0.5;
        }
      }
    }

    this.grid.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      this.grid.insert(this.enemies[i]);
    }

    this._updateSpawning(dt);
    this.weapons.update(dt);
    this._updateProjectiles(dt);
    this._updateEnemyProjectiles(dt);
    this._updateHazards(dt);
    this._updateEnemies(dt);
    this._updateGemsAndPickups(dt);
    this._updateCandles(dt);
    this._updateParticlesAndEffects(dt);

    this.camera.x += (this.player.x - this.camera.x) * Math.min(1, dt * 10);
    this.camera.y += (this.player.y - this.camera.y) * Math.min(1, dt * 10);
    if (this.camera.shake > 0) {
      this.camera.shake = Math.max(0, this.camera.shake - dt * 22);
    }

    if (this.player.hp <= 0) {
      this._finishRun(false);
    }
  }

  _getCurrentWave() {
    const p = this.progress;
    const waves = this.stage.waves;
    let active = waves[0];
    for (const w of waves) {
      if (p >= w.progress) active = w;
    }
    if (active.label !== this.currentWaveLabel) {
      this.currentWaveLabel = active.label;
      this.bus.emit('banner', active.label);
    }
    return active;
  }

  _getHpScale() {
    const p = this.progress;
    const greedScale = this.player.hasStigma('seraph_greed') ? 1.15 : 1.0;
    const modeHp = this.mode.hpMult || 1.0;
    // 平滑加速成长：标准模式无超武可惊险通关，Hard 模式全面高压挑战
    return (1 + p * 1.8 + Math.pow(p, 2.1) * 3.1) * this.stage.difficulty * modeHp * greedScale;
  }

  _updateSpawning(dt) {
    const p = this.progress;
    const wave = this._getCurrentWave();
    const hpScale = this._getHpScale();

    // 精英刷怪节点
    for (const ep of this.stage.eliteProgress) {
      if (p >= ep && !this.triggeredElites.has(ep)) {
        this.triggeredElites.add(ep);
        this._spawnEnemy('elite_fallen', hpScale * 0.88);
        this.bus.emit('banner', '⚠️ 堕落使徒·精英降临！击败可获圣辉宝箱');
      }
    }

    // 魔物包围圈事件（考验走位、超武爆发或交大招破局）
    for (const rp of this.stage.ringProgress) {
      if (p >= rp && !this.triggeredRings.has(rp)) {
        this.triggeredRings.add(rp);
        this._spawnSwarmRing(22, hpScale * 0.85);
        this.bus.emit('banner', '🚨 深渊包围阵型！注意走位突破重围');
      }
    }

    // 倒计时最后 25 秒提前平滑切入 Boss 曲热场，让 Boss 降临瞬间正好撞上高潮段落
    if (!this.bossWarningTriggered && this.elapsed >= this.durationSec - 25) {
      this.bossWarningTriggered = true;
      this.audio.playBgm('boss', 1200);
      this.bus.emit('banner', '⚠️ 深渊领主即将降临！最后 25 秒终末冲刺！');
    }

    // 终局 Boss 降临（按玩家当前超武数量、星级与模式难度动态适配血量）
    if (!this.bossSpawned && this.elapsed >= this.durationSec) {
      this.bossSpawned = true;
      const evolvedCount = this.weapons.slots.filter((s) => WEAPONS[s.id]?.isEvolved).length;
      const powerMult = 1 + evolvedCount * 0.72 + (this.charStar - 1) * 0.12;
      const bossScale = this.stage.difficulty * (this.mode.bossMult || 1.0) * powerMult;
      const boss = this._spawnEnemy('boss_abyss_lord', bossScale);
      this.activeBoss = boss;
      this.bossTelemetry.maxHp = boss.maxHp;
      this.bossTelemetry.spawnAt = Math.round(this.elapsed);
      this.audio.playBgm('boss');
      this.audio.playExplosion(true);
      this.bus.emit('banner', '🔥 终局 Boss · 深渊堕落领主 萨麦尔 降临！');
    }

    // 普通波次刷怪（Boss 战期间适度降低杂兵密度，突出 Boss 机制博弈）
    this.spawnTimer -= dt;
    const maxEnemies = this.bossSpawned ? 90 : 230;
    if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
      const rateMult = this.mode.spawnRateMult || 1.0;
      this.spawnTimer = (this.bossSpawned ? wave.interval * 1.9 : wave.interval) * rateMult;
      const count = this.bossSpawned ? Math.max(2, Math.floor(wave.count * 0.45)) : wave.count;
      for (let i = 0; i < count; i++) {
        const typeId = wave.pool[Math.floor(Math.random() * wave.pool.length)];
        this._spawnEnemy(typeId, hpScale);
      }
    }

    // 可破坏圣光烛台
    this.candleTimer -= dt;
    if (this.candleTimer <= 0 && this.candles.length < 7) {
      this.candleTimer = 17;
      const angle = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 240;
      this.candles.push({
        x: this.player.x + Math.cos(angle) * dist,
        y: this.player.y + Math.sin(angle) * dist,
        hp: 25,
        radius: 16,
      });
    }
  }

  _spawnPack(count) {
    for (let i = 0; i < count; i++) {
      this._spawnEnemy('imp', 1);
    }
  }

  _spawnSwarmRing(count, hpScale) {
    const ringRadius = 350;
    const typeId = this.progress > 0.5 ? 'hound' : 'bat';
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count;
      const e = this._spawnEnemy(typeId, hpScale);
      e.x = this.player.x + Math.cos(a) * ringRadius;
      e.y = this.player.y + Math.sin(a) * ringRadius;
    }
  }

  _spawnEnemy(typeId, hpScale = 1) {
    const def = ENEMIES[typeId];
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.max(window.innerWidth, window.innerHeight) * 0.56 + 90 + Math.random() * 75;
    const speedScale = (1 + this.progress * 0.22) * (this.mode.speedMult || 1.0);
    const dmgScale = this.stage.difficulty * (this.mode.damageMult || 1.0) * (1 + this.progress * 0.35);
    const enemy = {
      uid: nextEnemyUid++,
      typeId,
      name: def.name,
      x: this.player.x + Math.cos(angle) * dist,
      y: this.player.y + Math.sin(angle) * dist,
      hp: Math.round(def.hp * hpScale),
      maxHp: Math.round(def.hp * hpScale),
      speed: def.speed * speedScale * (0.94 + Math.random() * 0.12),
      damage: Math.round(def.damage * dmgScale),
      radius: def.radius,
      exp: def.exp,
      color: def.color,
      eyeColor: def.eyeColor,
      shape: def.shape,
      behavior: def.behavior || 'chase',
      knockbackResist: def.knockbackResist || 0,
      isElite: !!def.isElite,
      isBoss: !!def.isBoss,
      dropsChest: !!def.dropsChest,
      flashTimer: 0,
      knockVx: 0,
      knockVy: 0,
      dead: false,
      // 机制 AI 状态机
      aiState: 'idle',
      aiTimer: 1.2 + Math.random() * 1.4,
      chargeDx: 0,
      chargeDy: 0,
      chargeTargetX: 0,
      chargeTargetY: 0,
      bossPhase: 1,
      bossSkillIdx: 0,
      phaseInvulnTimer: 0,
      armorDamageWindow: 0,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  getEnemiesInRadius(x, y, radius) {
    const near = this.grid.queryRadius(x, y, radius + 48, this._queryBuf);
    const out = [];
    for (let i = 0; i < near.length; i++) {
      const e = near[i];
      if (e.dead) continue;
      if (Math.hypot(e.x - x, e.y - y) <= radius + e.radius) {
        out.push(e);
      }
    }
    return out;
  }

  findNearestEnemy(x, y, maxDist = 600) {
    let best = null;
    let bestDist = maxDist;
    const near = this.grid.queryRadius(x, y, maxDist, this._queryBuf);
    for (let i = 0; i < near.length; i++) {
      const e = near[i];
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  damageEnemy(enemy, dmg, isCrit, weaponId, knockback = 24, fromSplash = false) {
    if (enemy.dead) return;
    if (enemy.phaseInvulnTimer > 0) {
      if (Math.random() < 0.25) {
        this.spawnDamageText(enemy.x, enemy.y - enemy.radius, '🛡️ 免疫', false, '#ff9cb0');
      }
      return;
    }
    // Boss 深渊霸体软护甲（Boss Armor）：1 秒内承受伤害超过 3.4% 最大血量后，超出部分减伤 70%，杜绝贴脸秒杀
    let finalDmg = dmg;
    if (enemy.isBoss) {
      const softCap = enemy.maxHp * 0.034;
      if (enemy.armorDamageWindow >= softCap) {
        finalDmg = Math.max(1, Math.round(dmg * 0.3));
      } else if (enemy.armorDamageWindow + dmg > softCap) {
        const normalPart = softCap - enemy.armorDamageWindow;
        const reducedPart = (dmg - normalPart) * 0.3;
        finalDmg = Math.max(1, Math.round(normalPart + reducedPart));
      }
      enemy.armorDamageWindow += finalDmg;
      this.bossTelemetry.damageDealt += finalDmg;
    }

    enemy.hp -= finalDmg;
    // Boss 50% 血量强制锁血并触发 1.5s 无敌转场，杜绝光速秒杀跳过二阶段
    if (enemy.isBoss && enemy.bossPhase === 1 && enemy.hp <= enemy.maxHp * 0.5) {
      enemy.hp = Math.round(enemy.maxHp * 0.5);
      enemy.bossPhase = 2;
      enemy.phaseInvulnTimer = 1.5;
      this.bossTelemetry.phase2At = Math.round(this.elapsed);
      enemy.speed *= 1.2;
      this.shakeCamera(12);
      this.addVisualEffect({
        kind: 'shockwave',
        x: enemy.x,
        y: enemy.y,
        radius: 320,
        color: '#ff2454',
        life: 0.6,
        maxLife: 0.6,
      });
      this.bus.emit('banner', '🔥 萨麦尔进入【狂暴二阶段】！暗影护盾展开，弹幕全面强化！');
      this._spawnSwarmRing(12, this._getHpScale() * 0.65);
    }
    enemy.flashTimer = 0.11;
    this.totalDamage += finalDmg;
    if (weaponId && weaponId !== 'ultimate') {
      this.weapons.recordDamage(weaponId, finalDmg);
    }

    if (knockback > 0 && enemy.knockbackResist < 1 && enemy.aiState !== 'charging') {
      const dx = enemy.x - this.player.x;
      const dy = enemy.y - this.player.y;
      const len = Math.hypot(dx, dy) || 1;
      const kb = knockback * (1 - enemy.knockbackResist);
      enemy.knockVx = (dx / len) * kb * 3.8;
      enemy.knockVy = (dy / len) * kb * 3.8;
    }

    this.spawnDamageText(enemy.x, enemy.y - enemy.radius, finalDmg, isCrit);
    this.audio.playHit(isCrit);

    // 圣痕「炽热印记」：暴击概率触发圣光爆破
    if (isCrit && !fromSplash && this.player.hasStigma('radiant_blast') && Math.random() < 0.38) {
      this.audio.playExplosion(false);
      this.addVisualEffect({
        kind: 'shockwave',
        x: enemy.x,
        y: enemy.y,
        radius: 72,
        color: '#ffe07a',
        life: 0.22,
        maxLife: 0.22,
      });
      const splash = this.getEnemiesInRadius(enemy.x, enemy.y, 72);
      for (const se of splash) {
        if (se.uid !== enemy.uid) {
          this.damageEnemy(se, Math.round(dmg * 0.6), false, weaponId, 16, true);
        }
      }
    }

    if (enemy.hp <= 0) {
      this._killEnemy(enemy);
    }
  }

  _killEnemy(enemy) {
    enemy.dead = true;
    this.kills += 1;
    // 圣痕「圣辉虹吸」：每 25 杀回复 5 HP
    if (this.player.hasStigma('soul_siphon') && this.kills % 25 === 0) {
      this.player.heal(5);
      this.spawnDamageText(this.player.x, this.player.y - 28, '+5 HP', false, '#5ef2a8');
    }
    // 大幅收紧大招充能：约每 55~75 秒攒满一次作为战略底牌
    this.player.addUltEnergy(enemy.isElite ? 7 : 0.26);
    this.spawnParticles(enemy.x, enemy.y, enemy.color, enemy.isElite || enemy.isBoss ? 18 : 6, 130);

    this._spawnGem(enemy.x, enemy.y, enemy.exp);

    if (enemy.dropsChest) {
      this.pickups.push({ kind: 'chest', x: enemy.x, y: enemy.y, pulse: 0 });
    } else if (Math.random() < 0.014) {
      this.pickups.push({ kind: 'feather', x: enemy.x, y: enemy.y, value: 1, pulse: 0 });
    }

    if (enemy.isBoss) {
      this.activeBoss = null;
      this.bossTelemetry.killAt = Math.round(this.elapsed);
      this.runFeathers += 30;
      this._finishRun(true);
    }
  }

  _spawnGem(x, y, value) {
    if (this.gems.length >= 220) {
      const target = this.gems[Math.floor(Math.random() * this.gems.length)];
      target.value += value;
      target.tier = target.value >= 35 ? 2 : target.value >= 14 ? 1 : 0;
      return;
    }
    this.gems.push({
      x,
      y,
      value,
      tier: value >= 35 ? 2 : value >= 14 ? 1 : 0,
      magnetized: false,
    });
  }

  _hurtPlayer(damage) {
    const res = this.player.takeDamage(damage);
    if (res === 'blocked') {
      this.audio.playShieldBlock();
      this.addVisualEffect({
        kind: 'shockwave',
        x: this.player.x,
        y: this.player.y,
        radius: 170,
        color: '#7ce8ff',
        life: 0.3,
        maxLife: 0.3,
      });
      for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
        const ep = this.enemyProjectiles[i];
        if (Math.hypot(ep.x - this.player.x, ep.y - this.player.y) <= 180) {
          this.enemyProjectiles.splice(i, 1);
        }
      }
      this.spawnDamageText(this.player.x, this.player.y - 28, '🛡️ 护盾格挡', false, '#7ce8ff');
    } else if (res === 'revived') {
      this.audio.playUltimate();
      this.shakeCamera(10);
      this.bus.emit('banner', '✨ 3★ 圣光护佑触发！抵御致命伤害并震退群魔');
      this.addVisualEffect({
        kind: 'shockwave',
        x: this.player.x,
        y: this.player.y,
        radius: 260,
        color: '#7ef7c5',
        life: 0.45,
        maxLife: 0.45,
      });
      this.enemyProjectiles.length = 0;
      const near = this.getEnemiesInRadius(this.player.x, this.player.y, 260);
      for (const e of near) {
        this.damageEnemy(e, Math.round(120 * this.player.stats.might), true, 'ultimate', 220);
      }
    } else if (res === 'damaged') {
      this.audio.playPlayerHurt();
      this.shakeCamera(6);
      this.spawnDamageText(this.player.x, this.player.y - 24, `-${damage}`, false, '#ff5b77');
    }
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.kind === 'homing') {
        const target = this.findNearestEnemy(p.x, p.y, 460);
        if (target) {
          const desired = Math.atan2(target.y - p.y, target.x - p.x);
          const curr = Math.atan2(p.vy, p.vx);
          let diff = desired - curr;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAngle = curr + Math.max(-6.5 * dt, Math.min(6.5 * dt, diff));
          p.vx = Math.cos(nextAngle) * p.speed;
          p.vy = Math.sin(nextAngle) * p.speed;
          p.angle = nextAngle;
        }
      } else if (p.kind === 'boomerang') {
        p.vx += p.accelX * dt;
        p.vy += p.accelY * dt;
        p.angle += 11 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      for (let c = this.candles.length - 1; c >= 0; c--) {
        const candle = this.candles[c];
        if (Math.hypot(candle.x - p.x, candle.y - p.y) <= candle.radius + p.radius) {
          candle.hp -= p.damage;
          this.spawnParticles(candle.x, candle.y, '#ffe694', 5, 90);
          if (candle.hp <= 0) {
            this._breakCandle(candle);
            this.candles.splice(c, 1);
          }
        }
      }

      const near = this.grid.queryRadius(p.x, p.y, p.radius + 48, this._queryBuf);
      for (let j = 0; j < near.length; j++) {
        const e = near[j];
        if (e.dead || p.hitSet.has(e.uid)) continue;
        if (Math.hypot(e.x - p.x, e.y - p.y) <= e.radius + p.radius) {
          p.hitSet.add(e.uid);
          this.damageEnemy(e, p.damage, p.isCrit, p.weaponId, 20);

          if (p.leechChance && p.isCrit && Math.random() < p.leechChance) {
            this.player.heal(2);
          }

          if (p.splashRadius > 0) {
            this.audio.playExplosion(false);
            this.addVisualEffect({
              kind: 'shockwave',
              x: p.x,
              y: p.y,
              radius: p.splashRadius,
              color: p.color,
              life: 0.22,
              maxLife: 0.22,
            });
            const splashHits = this.getEnemiesInRadius(p.x, p.y, p.splashRadius);
            for (const se of splashHits) {
              if (se.uid !== e.uid) {
                this.damageEnemy(se, Math.round(p.damage * 0.65), false, p.weaponId, 16);
              }
            }
          }

          p.pierce -= 1;
          if (p.pierce <= 0) {
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  _updateEnemyProjectiles(dt) {
    const px = this.player.x;
    const py = this.player.y;
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const b = this.enemyProjectiles[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.enemyProjectiles.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (Math.hypot(b.x - px, b.y - py) <= b.radius + this.player.radius - 3) {
        this._hurtPlayer(b.damage);
        this.spawnParticles(b.x, b.y, b.color || '#ff4d79', 6, 90);
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  _updateHazards(dt) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.elapsed += dt;
      if (h.elapsed >= h.delay) {
        // 引爆地面红圈
        this.addVisualEffect({
          kind: 'shockwave',
          x: h.x,
          y: h.y,
          radius: h.radius,
          color: h.color || '#ff4d6d',
          life: 0.28,
          maxLife: 0.28,
        });
        this.spawnParticles(h.x, h.y, h.color || '#ff6b4a', 14, 150);
        this.audio.playExplosion(true);
        this.shakeCamera(4);
        if (Math.hypot(this.player.x - h.x, this.player.y - h.y) <= h.radius + this.player.radius - 4) {
          this._hurtPlayer(h.damage);
        }
        this.hazards.splice(i, 1);
      }
    }
  }

  _breakCandle(candle) {
    const roll = Math.random();
    if (roll < 0.42) {
      this.pickups.push({ kind: 'heal', x: candle.x, y: candle.y, pulse: 0 });
    } else if (roll < 0.72) {
      this.pickups.push({ kind: 'magnet', x: candle.x, y: candle.y, pulse: 0 });
    } else {
      this.pickups.push({ kind: 'feather', x: candle.x, y: candle.y, value: 3, pulse: 0 });
    }
  }

  _updateEnemies(dt) {
    const px = this.player.x;
    const py = this.player.y;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.flashTimer > 0) e.flashTimer -= dt;
      if (e.phaseInvulnTimer > 0) e.phaseInvulnTimer -= dt;
      if (e.isBoss && e.armorDamageWindow > 0) {
        // 每秒平滑恢复软护甲阈值窗口
        e.armorDamageWindow = Math.max(0, e.armorDamageWindow - e.maxHp * 0.034 * dt);
      }

      const dx = px - e.x;
      const dy = py - e.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (dist > 1350 && !e.isElite && !e.isBoss) {
        const a = Math.random() * Math.PI * 2;
        e.x = px + Math.cos(a) * 740;
        e.y = py + Math.sin(a) * 740;
        continue;
      }

      // 根据行为类型驱动怪物 AI
      if (e.behavior === 'boss') {
        this._updateBossAI(e, dx, dy, dist, dt);
      } else if (e.behavior === 'elite_caster') {
        this._updateEliteAI(e, dx, dy, dist, dt);
      } else if (e.behavior === 'charger') {
        this._updateChargerAI(e, dx, dy, dist, dt);
      } else if (e.behavior === 'ranged') {
        this._updateRangedAI(e, dx, dy, dist, dt);
      } else if (e.behavior === 'exploder') {
        this._updateExploderAI(e, dx, dy, dist, dt);
      } else {
        e.x += ((dx / dist) * e.speed + e.knockVx) * dt;
        e.y += ((dy / dist) * e.speed + e.knockVy) * dt;
      }

      e.knockVx *= Math.pow(0.04, dt);
      e.knockVy *= Math.pow(0.04, dt);

      // 防重叠推挤（冲锋中不推挤）
      if (e.aiState !== 'charging') {
        const neighbors = this.grid.queryRadius(e.x, e.y, e.radius * 2, this._queryBuf);
        for (let j = 0; j < neighbors.length && j < 8; j++) {
          const other = neighbors[j];
          if (other === e || other.dead) continue;
          const ox = e.x - other.x;
          const oy = e.y - other.y;
          const od = Math.hypot(ox, oy);
          const minDist = e.radius + other.radius;
          if (od > 0.01 && od < minDist) {
            const push = (minDist - od) * 0.35;
            e.x += (ox / od) * push;
            e.y += (oy / od) * push;
          }
        }
      }

      if (!e.dead && dist < e.radius + this.player.radius - 2) {
        this._hurtPlayer(e.damage);
      }
    }
  }

  _updateChargerAI(e, dx, dy, dist, dt) {
    const def = ENEMIES[e.typeId];
    if (e.aiState === 'windup') {
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'charging';
        e.aiTimer = 0.55;
      }
      return;
    }
    if (e.aiState === 'charging') {
      e.aiTimer -= dt;
      e.x += e.chargeDx * def.chargeSpeed * dt;
      e.y += e.chargeDy * def.chargeSpeed * dt;
      if (e.aiTimer <= 0) {
        e.aiState = 'cooldown';
        e.aiTimer = 2.4;
      }
      return;
    }

    // 正常追击
    e.x += ((dx / dist) * e.speed + e.knockVx) * dt;
    e.y += ((dy / dist) * e.speed + e.knockVy) * dt;
    e.aiTimer -= dt;
    if (e.aiTimer <= 0 && dist < def.chargeRange && dist > 70) {
      e.aiState = 'windup';
      e.aiTimer = 0.72;
      e.chargeDx = dx / dist;
      e.chargeDy = dy / dist;
      e.chargeTargetX = e.x + e.chargeDx * 260;
      e.chargeTargetY = e.y + e.chargeDy * 260;
    }
  }

  _updateRangedAI(e, dx, dy, dist, dt) {
    const def = ENEMIES[e.typeId];
    // 保持中距离走位，太近稍退、太远靠近
    if (dist > def.shootRange * 0.85) {
      e.x += ((dx / dist) * e.speed + e.knockVx) * dt;
      e.y += ((dy / dist) * e.speed + e.knockVy) * dt;
    } else if (dist < 160) {
      e.x += (-(dx / dist) * e.speed * 0.55 + e.knockVx) * dt;
      e.y += (-(dy / dist) * e.speed * 0.55 + e.knockVy) * dt;
    } else {
      e.x += e.knockVx * dt;
      e.y += e.knockVy * dt;
    }

    e.aiTimer -= dt;
    if (e.aiTimer <= 0 && dist <= def.shootRange + 80) {
      e.aiTimer = def.shootCooldown;
      const angle = Math.atan2(dy, dx);
      this.spawnEnemyProjectile({
        x: e.x,
        y: e.y,
        vx: Math.cos(angle) * def.bulletSpeed,
        vy: Math.sin(angle) * def.bulletSpeed,
        radius: 7,
        damage: Math.round(e.damage * 0.9),
        color: '#ff4d79',
        life: 3.0,
      });
    }
  }

  _updateExploderAI(e, dx, dy, dist, dt) {
    const def = ENEMIES[e.typeId];
    if (e.aiState === 'priming') {
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.dead = true;
        this.audio.playExplosion(true);
        this.spawnParticles(e.x, e.y, '#ff6f3c', 16, 160);
        this.addVisualEffect({
          kind: 'shockwave',
          x: e.x,
          y: e.y,
          radius: def.explodeRadius,
          color: '#ff6f3c',
          life: 0.25,
          maxLife: 0.25,
        });
        if (Math.hypot(this.player.x - e.x, this.player.y - e.y) <= def.explodeRadius) {
          this._hurtPlayer(e.damage);
        }
      }
      return;
    }

    e.x += ((dx / dist) * e.speed + e.knockVx) * dt;
    e.y += ((dy / dist) * e.speed + e.knockVy) * dt;
    if (dist <= def.explodeTriggerDist) {
      e.aiState = 'priming';
      e.aiTimer = 0.95;
      this.spawnHazard({
        x: e.x,
        y: e.y,
        radius: def.explodeRadius,
        delay: 0.95,
        elapsed: 0,
        damage: 0, // 伤害由自爆本体结算，避免重复扣血
        color: '#ff6f3c',
      });
    }
  }

  _updateEliteAI(e, dx, dy, dist, dt) {
    e.x += ((dx / dist) * e.speed + e.knockVx) * dt;
    e.y += ((dy / dist) * e.speed + e.knockVy) * dt;

    e.aiTimer -= dt;
    if (e.aiTimer <= 0 && dist < 480) {
      e.aiTimer = 3.2;
      const baseAngle = Math.atan2(dy, dx);
      for (let i = -2; i <= 2; i++) {
        const a = baseAngle + i * 0.22;
        this.spawnEnemyProjectile({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 245,
          vy: Math.sin(a) * 245,
          radius: 8,
          damage: Math.round(e.damage * 0.8),
          color: '#ff5286',
          life: 3.2,
        });
      }
    }
  }

  _updateBossAI(boss, dx, dy, dist, dt) {
    if (boss.phaseInvulnTimer > 0) {
      // 转场蓄力停顿，准备释放二阶段狂暴弹幕
      return;
    }

    const enraged = boss.bossPhase === 2;

    // 冲锋蓄力状态
    if (boss.aiState === 'windup') {
      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        boss.aiState = 'charging';
        boss.aiTimer = 0.72;
      }
      return;
    }

    // 高速冲锋状态
    if (boss.aiState === 'charging') {
      boss.aiTimer -= dt;
      const dashSpeed = enraged ? 540 : 450;
      boss.x += boss.chargeDx * dashSpeed * dt;
      boss.y += boss.chargeDy * dashSpeed * dt;
      if (Math.random() < 0.4) {
        this.spawnParticles(boss.x, boss.y, '#ff2454', 2, 80);
      }
      if (boss.aiTimer <= 0) {
        boss.aiState = 'idle';
        boss.aiTimer = enraged ? 1.8 : 2.5;
      }
      return;
    }

    // 常规压迫追击
    boss.x += (dx / dist) * boss.speed * dt;
    boss.y += (dy / dist) * boss.speed * dt;

    boss.aiTimer -= dt;
    if (boss.aiTimer > 0) return;

    const skill = boss.bossSkillIdx % 3;
    boss.bossSkillIdx += 1;

    if (skill === 0) {
      // 技能 1：环形深渊弹幕
      const count = enraged ? 16 : 11;
      const offset = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const a = offset + (i * Math.PI * 2) / count;
        this.spawnEnemyProjectile({
          x: boss.x,
          y: boss.y,
          vx: Math.cos(a) * (enraged ? 265 : 225),
          vy: Math.sin(a) * (enraged ? 265 : 225),
          radius: 9,
          damage: Math.round(boss.damage * 0.75),
          color: '#ff2f5e',
          life: 4.0,
        });
      }
      boss.aiTimer = enraged ? 2.1 : 2.9;
    } else if (skill === 1) {
      // 技能 2：多点地面红圈天罚
      const strikes = enraged ? 6 : 4;
      for (let i = 0; i < strikes; i++) {
        const tx = i === 0 ? this.player.x : this.player.x + (Math.random() - 0.5) * 340;
        const ty = i === 0 ? this.player.y : this.player.y + (Math.random() - 0.5) * 340;
        this.spawnHazard({
          x: tx,
          y: ty,
          radius: enraged ? 92 : 80,
          delay: enraged ? 1.05 : 1.22,
          elapsed: 0,
          damage: Math.round(boss.damage * 0.9),
          color: '#ff3b6b',
        });
      }
      boss.aiTimer = enraged ? 2.2 : 3.0;
    } else {
      // 技能 3：暗影蓄力红线冲锋
      boss.aiState = 'windup';
      boss.aiTimer = enraged ? 0.72 : 0.92;
      boss.chargeDx = dx / dist;
      boss.chargeDy = dy / dist;
      boss.chargeTargetX = boss.x + boss.chargeDx * 390;
      boss.chargeTargetY = boss.y + boss.chargeDy * 390;
    }
  }

  _updateGemsAndPickups(dt) {
    const px = this.player.x;
    const py = this.player.y;
    const pickupRange = this.player.stats.pickupRange;

    for (let i = this.gems.length - 1; i >= 0; i--) {
      const g = this.gems[i];
      const dx = px - g.x;
      const dy = py - g.y;
      const dist = Math.hypot(dx, dy);

      if (dist < pickupRange) g.magnetized = true;
      if (g.magnetized) {
        const speed = 520;
        g.x += (dx / (dist || 1)) * speed * dt;
        g.y += (dy / (dist || 1)) * speed * dt;
      }

      if (dist < 22) {
        this.gems.splice(i, 1);
        this.audio.playGem();
        // 4 分钟标准模式额外给 1.25x 经验倍率，保证流畅成型超武
        const modeExpBoost = this.mode.id === 'standard' ? 1.28 : 1.0;
        const leveledUp = this.player.gainExp(g.value * modeExpBoost);
        if (leveledUp) {
          this.audio.playLevelUp();
          this.bus.emit('level_up');
        }
      }
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.pulse += dt * 4;
      const dist = Math.hypot(px - p.x, py - p.y);
      if (dist < 32) {
        this.pickups.splice(i, 1);
        if (p.kind === 'chest') {
          this.bus.emit('open_chest');
        } else if (p.kind === 'heal') {
          this.player.heal(35);
          this.spawnDamageText(px, py - 28, '+35 HP', false, '#5ef2a8');
          this.audio.playGem();
        } else if (p.kind === 'magnet') {
          for (const g of this.gems) g.magnetized = true;
          this.bus.emit('banner', '🧲 圣光磁力！吸收全图经验圣晶');
          this.audio.playLevelUp();
        } else if (p.kind === 'feather') {
          this.runFeathers += p.value || 1;
          this.spawnDamageText(px, py - 28, `+${p.value || 1} 🪶`, false, '#ffe57a');
          this.audio.playGem();
        }
      }
    }
  }

  _updateCandles() {
    for (let i = this.candles.length - 1; i >= 0; i--) {
      const c = this.candles[i];
      if (Math.hypot(c.x - this.player.x, c.y - this.player.y) > 1500) {
        this.candles.splice(i, 1);
      }
    }
  }

  _updateParticlesAndEffects(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = this.damageTexts.length - 1; i >= 0; i--) {
      const t = this.damageTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.damageTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
    }

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.effects.splice(i, 1);
      }
    }
  }

  _finishRun(victory) {
    if (this.isFinished) return;
    this.isFinished = true;
    this.victory = victory;

    // 重平衡后的圣羽经济：单局标准 6 分钟通关约 75~100 圣羽，失败约 20~55 圣羽
    const baseReward =
      Math.floor(Math.min(1, this.progress) * 30) +
      Math.floor(this.kills / 32) +
      (victory ? 42 : 0);
    const totalFeathers = Math.round(
      (this.runFeathers + baseReward) *
        this.player.stats.featherMult *
        this.stage.featherBonus *
        this.mode.featherBonus
    );
    this.runFeathers = Math.max(5, totalFeathers);

    // 补录结算最终快照
    this.timeline.push({
      t: Math.round(this.elapsed),
      k: this.kills,
      lv: this.player.level,
      d: Math.round(this.totalDamage),
    });

    this.bus.emit('game_over', {
      victory,
      mode: this.mode,
      charStar: this.charStar,
      equippedStigmata: this.equippedStigmata,
      elapsed: this.elapsed,
      kills: this.kills,
      level: this.player.level,
      totalDamage: this.totalDamage,
      feathersEarned: this.runFeathers,
      character: this.character,
      stage: this.stage,
      bossTelemetry: { ...this.bossTelemetry },
      timeline: [...this.timeline],
      weapons: this.weapons.slots.map((s) => ({
        id: s.id,
        level: s.level,
        damage: Math.round(this.weapons.damageStats.get(s.id) || 0),
      })),
    });
  }
}
