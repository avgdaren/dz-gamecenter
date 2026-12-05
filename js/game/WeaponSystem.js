import { WEAPONS, WEAPON_MAX_LEVEL, BASE_WEAPON_IDS } from '../data/weapons.js';
import { PASSIVES, PASSIVE_MAX_LEVEL, PASSIVE_IDS } from '../data/passives.js';

export const MAX_WEAPONS = 6;
export const MAX_PASSIVES = 6;

export class WeaponSystem {
  constructor(world) {
    this.world = world;
    this.slots = []; // { id, level, timer, orbitAngle }
    this.damageStats = new Map(); // weaponId -> totalDamage
  }

  addWeapon(weaponId) {
    const existing = this.slots.find((s) => s.id === weaponId);
    if (existing) {
      if (existing.level < WEAPON_MAX_LEVEL) {
        existing.level += 1;
      }
      return existing;
    }
    const slot = {
      id: weaponId,
      level: 1,
      timer: 0.15,
      orbitAngle: 0,
      orbitHitMap: new Map(), // enemyId -> lastHitTime
    };
    this.slots.push(slot);
    if (!this.damageStats.has(weaponId)) {
      this.damageStats.set(weaponId, 0);
    }
    return slot;
  }

  recordDamage(weaponId, dmg) {
    this.damageStats.set(weaponId, (this.damageStats.get(weaponId) || 0) + dmg);
  }

  getWeaponStats(slot) {
    const def = WEAPONS[slot.id];
    if (def.isEvolved) return def.stats;
    return def.levels[Math.min(slot.level, def.levels.length) - 1];
  }

  /**
   * 检测当前可进化的超武列表（武器满级且拥有对应圣物）
   */
  getEvolvableWeapons() {
    const player = this.world.player;
    const res = [];
    for (const slot of this.slots) {
      const def = WEAPONS[slot.id];
      if (!def || def.isEvolved) continue;
      if (slot.level >= WEAPON_MAX_LEVEL && def.passiveId && player.passives.has(def.passiveId)) {
        res.push(slot);
      }
    }
    return res;
  }

  evolveWeapon(slot) {
    const def = WEAPONS[slot.id];
    if (!def || !def.evolvedId) return null;
    const evolvedId = def.evolvedId;
    const prevDmg = this.damageStats.get(slot.id) || 0;
    slot.id = evolvedId;
    slot.level = 1;
    slot.timer = 0.05;
    this.damageStats.set(evolvedId, (this.damageStats.get(evolvedId) || 0) + prevDmg);
    return WEAPONS[evolvedId];
  }

  /**
   * 生成升级三选一选项
   */
  generateUpgradeChoices(count = 3) {
    const player = this.world.player;
    const pool = [];

    // 1. 已有武器升级
    for (const slot of this.slots) {
      const def = WEAPONS[slot.id];
      if (!def.isEvolved && slot.level < WEAPON_MAX_LEVEL) {
        const nextLv = slot.level + 1;
        const lvInfo = def.levels[nextLv - 1];
        const passiveDef = PASSIVES[def.passiveId];
        pool.push({
          kind: 'weapon',
          id: slot.id,
          icon: def.icon,
          iconUrl: def.iconUrl,
          name: def.name,
          tag: '武器强化',
          levelText: `LV.${slot.level} → LV.${nextLv}`,
          desc: lvInfo.note || def.desc,
          synergy: passiveDef ? `超武搭配：${passiveDef.name}` : '',
          weight: 1.4,
        });
      }
    }

    // 2. 新武器
    if (this.slots.length < MAX_WEAPONS) {
      for (const wid of BASE_WEAPON_IDS) {
        const owned = this.slots.some((s) => s.id === wid || WEAPONS[s.id]?.baseId === wid);
        if (owned) continue;
        const def = WEAPONS[wid];
        const passiveDef = PASSIVES[def.passiveId];
        pool.push({
          kind: 'weapon',
          id: wid,
          icon: def.icon,
          iconUrl: def.iconUrl,
          name: def.name,
          tag: '新武器',
          levelText: 'NEW · LV.1',
          desc: def.desc,
          synergy: passiveDef ? `超武搭配：${passiveDef.name}` : '',
          weight: 1.1,
        });
      }
    }

    // 3. 已有被动升级
    for (const [pid, lv] of player.passives.entries()) {
      if (lv < PASSIVE_MAX_LEVEL) {
        const def = PASSIVES[pid];
        const wDef = WEAPONS[def.evolves];
        pool.push({
          kind: 'passive',
          id: pid,
          icon: def.icon,
          iconUrl: def.iconUrl,
          name: def.name,
          tag: '圣物强化',
          levelText: `LV.${lv} → LV.${lv + 1}`,
          desc: def.desc,
          synergy: wDef ? `进化关联：${wDef.name}` : '',
          weight: 1.2,
        });
      }
    }

    // 4. 新被动（当玩家已有对应 Lv.4~5 武器时大幅提升权重，减少凑不齐超武的挫败感）
    if (player.passives.size < MAX_PASSIVES) {
      for (const pid of PASSIVE_IDS) {
        if (player.passives.has(pid)) continue;
        const def = PASSIVES[pid];
        const matchingSlot = this.slots.find((s) => WEAPONS[s.id]?.passiveId === pid);
        const wDef = matchingSlot ? WEAPONS[matchingSlot.id] : WEAPONS[def.evolves];
        const isHighLvMatch = matchingSlot && matchingSlot.level >= 4;
        pool.push({
          kind: 'passive',
          id: pid,
          icon: def.icon,
          iconUrl: def.iconUrl,
          name: def.name,
          tag: isHighLvMatch ? '超武必备' : matchingSlot ? '推荐圣物' : '新圣物',
          levelText: 'NEW · LV.1',
          desc: def.desc,
          synergy: wDef ? `可进化：${wDef.name}` : '',
          weight: isHighLvMatch ? 3.2 : matchingSlot ? 2.0 : 0.9,
        });
      }
    }

    // 加权随机抽取
    const picked = [];
    const candidates = [...pool];
    while (picked.length < count && candidates.length > 0) {
      const totalWeight = candidates.reduce((acc, c) => acc + c.weight, 0);
      let r = Math.random() * totalWeight;
      let idx = 0;
      for (let i = 0; i < candidates.length; i++) {
        r -= candidates[i].weight;
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      picked.push(candidates.splice(idx, 1)[0]);
    }

    // 保底：全满级时提供回血与圣羽奖励
    while (picked.length < count) {
      picked.push({
        kind: 'bonus',
        id: picked.length % 2 === 0 ? 'heal' : 'feathers',
        icon: picked.length % 2 === 0 ? '💖' : '🪶',
        name: picked.length % 2 === 0 ? '圣光治愈' : '圣羽赐福',
        tag: '满级祝福',
        levelText: 'BONUS',
        desc: picked.length % 2 === 0 ? '立即恢复 40% 最大生命值。' : '立即获得 8 枚圣羽。',
        synergy: '构筑已趋近完美！',
      });
    }

    return picked;
  }

  applyChoice(choice) {
    if (choice.kind === 'weapon') {
      this.addWeapon(choice.id);
    } else if (choice.kind === 'passive') {
      this.world.player.addPassive(choice.id);
    } else if (choice.kind === 'bonus') {
      if (choice.id === 'heal') {
        this.world.player.heal(this.world.player.stats.maxHp * 0.4);
      } else {
        this.world.runFeathers += 8;
      }
    }
  }

  update(dt) {
    const player = this.world.player;
    const pStats = player.stats;

    for (const slot of this.slots) {
      const def = WEAPONS[slot.id];
      const st = this.getWeaponStats(slot);

      if (def.type === 'orbit') {
        this._updateOrbit(slot, def, st, dt);
        continue;
      }

      slot.timer -= dt;
      if (slot.timer > 0) continue;

      const cd = st.cooldown * pStats.cooldown;
      slot.timer = Math.max(0.12, cd);

      if (def.type === 'projectile_nearest') {
        this._fireNearest(slot, def, st);
      } else if (def.type === 'abyss_feather') {
        this._fireAbyssFeather(slot, def, st);
      } else if (def.type === 'strike_random') {
        this._fireThunder(slot, def, st);
      } else if (def.type === 'aura') {
        this._fireAura(slot, def, st);
      } else if (def.type === 'homing') {
        this._fireHoming(slot, def, st);
      } else if (def.type === 'boomerang') {
        this._fireBoomerang(slot, def, st);
      }
    }
  }

  _calcDamage(baseDmg, bonusCrit = 0) {
    const player = this.world.player;
    const dyn = player.getDynamicCombatMods();
    const isCrit = Math.random() < player.stats.critChance + bonusCrit + dyn.bonusCrit;
    const dmg = Math.round(
      baseDmg * player.stats.might * dyn.mightMult * (isCrit ? player.stats.critMult : 1)
    );
    return { dmg, isCrit };
  }

  _fireNearest(slot, def, st) {
    const player = this.world.player;
    const target = this.world.findNearestEnemy(player.x, player.y, 680);
    let baseAngle = Math.atan2(player.facingY, player.facingX);
    if (target) {
      baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    }

    const spread = st.spread || 0.16;
    for (let i = 0; i < st.count; i++) {
      const offset = (i - (st.count - 1) / 2) * spread;
      const angle = baseAngle + offset;
      const { dmg, isCrit } = this._calcDamage(st.damage);
      this.world.spawnProjectile({
        weaponId: slot.id,
        kind: 'feather',
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * st.speed,
        vy: Math.sin(angle) * st.speed,
        angle,
        damage: dmg,
        isCrit,
        radius: st.size * player.stats.area,
        pierce: st.pierce,
        life: 1.4,
        color: def.color,
        isEvolved: !!def.isEvolved,
      });
    }
    this.world.audio.playShoot('feather');
  }

  _fireAbyssFeather(slot, def, st) {
    const player = this.world.player;
    const target = this.world.findNearestEnemy(player.x, player.y, 700);
    let baseAngle = Math.atan2(player.facingY, player.facingX);
    if (target) {
      baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    }

    const spread = st.spread || 0.17;
    for (let i = 0; i < st.count; i++) {
      const offset = (i - (st.count - 1) / 2) * spread;
      const angle = baseAngle + offset;
      const { dmg, isCrit } = this._calcDamage(st.damage, st.bonusCrit || 0);
      this.world.spawnProjectile({
        weaponId: slot.id,
        kind: 'abyss_feather',
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * st.speed,
        vy: Math.sin(angle) * st.speed,
        angle,
        damage: dmg,
        isCrit,
        radius: st.size * player.stats.area,
        pierce: st.pierce,
        splashRadius: st.splashRadius ? st.splashRadius * player.stats.area : 0,
        leechChance: st.leechChance || 0,
        life: 1.45,
        color: def.color,
        isEvolved: !!def.isEvolved,
      });
    }
    this.world.audio.playShoot('abyss');
  }

  _fireThunder(slot, def, st) {
    const player = this.world.player;
    const visible = this.world.getEnemiesInRadius(player.x, player.y, 480);
    if (visible.length === 0) return;

    const strikeRadius = st.radius * player.stats.area;
    for (let i = 0; i < st.count; i++) {
      const target = visible[Math.floor(Math.random() * visible.length)];
      if (!target) continue;
      const tx = target.x + (Math.random() - 0.5) * 24;
      const ty = target.y + (Math.random() - 0.5) * 24;

      this.world.addVisualEffect({
        kind: 'thunder',
        x: tx,
        y: ty,
        radius: strikeRadius,
        color: def.color,
        life: 0.28,
        maxLife: 0.28,
      });

      const hitList = this.world.getEnemiesInRadius(tx, ty, strikeRadius);
      for (const enemy of hitList) {
        const { dmg, isCrit } = this._calcDamage(st.damage);
        this.world.damageEnemy(enemy, dmg, isCrit, slot.id, 35);
      }
    }
    this.world.audio.playThunder();
    this.world.shakeCamera(def.isEvolved ? 5 : 3);
  }

  _fireAura(slot, def, st) {
    const player = this.world.player;
    const r = st.radius * player.stats.area;
    const enemies = this.world.getEnemiesInRadius(player.x, player.y, r);
    for (const enemy of enemies) {
      const { dmg, isCrit } = this._calcDamage(st.damage);
      this.world.damageEnemy(enemy, dmg, isCrit, slot.id, st.knockback || 40);
    }
    if (st.healPerTick && enemies.length > 0) {
      player.heal(st.healPerTick);
    }
  }

  _updateOrbit(slot, def, st, dt) {
    const player = this.world.player;
    slot.orbitAngle += st.rotSpeed * dt;
    const radius = st.radius * player.stats.area;
    const orbSize = st.orbSize * player.stats.area;
    const now = this.world.elapsed;

    // 清理过期命中记录
    if (slot.orbitHitMap.size > 120) {
      for (const [eid, t] of slot.orbitHitMap.entries()) {
        if (now - t > 0.5) slot.orbitHitMap.delete(eid);
      }
    }

    for (let i = 0; i < st.count; i++) {
      const angle = slot.orbitAngle + (i * Math.PI * 2) / st.count;
      const ox = player.x + Math.cos(angle) * radius;
      const oy = player.y + Math.sin(angle) * radius;
      const hits = this.world.getEnemiesInRadius(ox, oy, orbSize + 20);
      for (const enemy of hits) {
        const dist = Math.hypot(enemy.x - ox, enemy.y - oy);
        if (dist <= orbSize + enemy.radius) {
          const lastHit = slot.orbitHitMap.get(enemy.uid) || -1;
          if (now - lastHit >= 0.32) {
            slot.orbitHitMap.set(enemy.uid, now);
            const { dmg, isCrit } = this._calcDamage(st.damage);
            this.world.damageEnemy(enemy, dmg, isCrit, slot.id, 65);
          }
        }
      }
    }
  }

  _fireHoming(slot, def, st) {
    const player = this.world.player;
    for (let i = 0; i < st.count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const { dmg, isCrit } = this._calcDamage(st.damage);
      this.world.spawnProjectile({
        weaponId: slot.id,
        kind: 'homing',
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * st.speed,
        vy: Math.sin(angle) * st.speed,
        speed: st.speed,
        angle,
        damage: dmg,
        isCrit,
        radius: st.size * player.stats.area,
        pierce: 1,
        splashRadius: st.splashRadius ? st.splashRadius * player.stats.area : 0,
        life: 2.6,
        color: def.color,
        isEvolved: !!def.isEvolved,
      });
    }
    this.world.audio.playShoot('homing');
  }

  _fireBoomerang(slot, def, st) {
    const player = this.world.player;
    const target = this.world.findNearestEnemy(player.x, player.y, 560);
    let baseAngle = Math.atan2(player.facingY, player.facingX);
    if (target) {
      baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    }

    for (let i = 0; i < st.count; i++) {
      const angle = baseAngle + (i - (st.count - 1) / 2) * 0.28;
      const { dmg, isCrit } = this._calcDamage(st.damage, st.bonusCrit || 0);
      this.world.spawnProjectile({
        weaponId: slot.id,
        kind: 'boomerang',
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * st.speed,
        vy: Math.sin(angle) * st.speed,
        accelX: -Math.cos(angle) * st.speed * 1.45,
        accelY: -Math.sin(angle) * st.speed * 1.45,
        angle: 0,
        damage: dmg,
        isCrit,
        radius: st.size * player.stats.area,
        pierce: 99,
        life: 2.0,
        color: def.color,
        isEvolved: !!def.isEvolved,
      });
    }
    this.world.audio.playShoot('boomerang');
  }
}
