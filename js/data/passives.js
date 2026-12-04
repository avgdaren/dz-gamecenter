/**
 * 被动圣物配置表（最高 Lv.5，与基础武器配对实现超武进化）
 */
export const PASSIVE_MAX_LEVEL = 5;

export const PASSIVES = {
  wind_feather: {
    id: 'wind_feather',
    name: '疾风之羽',
    icon: '🍃',
    iconUrl: './assets/icons/wind_feather.png',
    evolves: 'feather_blade',
    desc: '每级减少 7% 武器冷却时间。',
    statKey: 'cooldown',
    perLevel: -0.07,
  },
  thunder_seal: {
    id: 'thunder_seal',
    name: '雷霆圣印',
    icon: '💠',
    iconUrl: './assets/icons/thunder_seal.png',
    evolves: 'thunder_lance',
    desc: '每级增加 12% 武器攻击范围与弹幕体积。',
    statKey: 'area',
    perLevel: 0.12,
  },
  life_chalice: {
    id: 'life_chalice',
    name: '生命圣杯',
    icon: '🏆',
    iconUrl: './assets/icons/life_chalice.png',
    evolves: 'holy_aura',
    desc: '每级提升 18 点最大生命，并增加每秒生命回复。',
    statKey: 'maxHp',
    perLevel: 18,
    regenPerLevel: 0.6,
  },
  holy_hourglass: {
    id: 'holy_hourglass',
    name: '圣光沙漏',
    icon: '⏳',
    iconUrl: './assets/icons/holy_hourglass.png',
    evolves: 'star_orbit',
    desc: '每级增加 10% 全武器伤害。',
    statKey: 'might',
    perLevel: 0.1,
  },
  cherub_eye: {
    id: 'cherub_eye',
    name: '智天使之瞳',
    icon: '👁️',
    iconUrl: './assets/icons/cherub_eye.png',
    evolves: 'prayer_orb',
    desc: '每级增加 8% 移速与 25% 圣晶拾取范围。',
    statKey: 'moveSpeedPct',
    perLevel: 0.08,
    pickupPerLevel: 0.25,
  },
  lucky_clover: {
    id: 'lucky_clover',
    name: '幸运四叶',
    icon: '🍀',
    iconUrl: './assets/icons/lucky_clover.png',
    evolves: 'sacred_cross',
    desc: '每级增加 8% 暴击率与 12% 经验获取。',
    statKey: 'critChance',
    perLevel: 0.08,
    expPerLevel: 0.12,
  },
};

export const PASSIVE_IDS = Object.keys(PASSIVES);
