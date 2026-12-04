/**
 * 圣痕系统配置表（战前可自由装备最多 3 枚）
 */
export const MAX_EQUIPPED_STIGMATA = 3;

export const STIGMATA = [
  {
    id: 'aegis_shield',
    name: '圣光壁垒',
    icon: '🛡️',
    iconUrl: './assets/icons/aegis_shield.png',
    tag: '生存护盾',
    cost: 0,
    desc: '每 22 秒生成 1 层圣光护盾，抵挡一次任意伤害并震碎周围敌方弹幕。',
  },
  {
    id: 'radiant_blast',
    name: '炽热印记',
    icon: '💥',
    iconUrl: './assets/icons/radiant_blast.png',
    tag: '暴击爆发',
    cost: 0,
    desc: '触发暴击时有 38% 概率引发圣光爆破（半径 72），造成 60% 溅射伤害。',
  },
  {
    id: 'gale_pact',
    name: '疾风契约',
    icon: '🌪️',
    iconUrl: './assets/icons/gale_pact.png',
    tag: '机动急速',
    cost: 120,
    desc: '移动速度永久 +12%，武器冷却缩减额外 +8%。',
  },
  {
    id: 'fervor_hymn',
    name: '狂热圣咏',
    icon: '🔥',
    iconUrl: './assets/icons/fervor_hymn.png',
    tag: '残血狂暴',
    cost: 160,
    desc: '生命值低于 60% 时，全武器伤害 +28%、暴击率 +15%。',
  },
  {
    id: 'soul_siphon',
    name: '圣辉虹吸',
    icon: '💧',
    iconUrl: './assets/icons/soul_siphon.png',
    tag: '割草续航',
    cost: 180,
    desc: '每净化 25 只魔物恢复 5 点生命值。',
  },
  {
    id: 'revelation_tome',
    name: '启示之书',
    icon: '📜',
    iconUrl: './assets/icons/revelation_tome.png',
    tag: '急速构筑',
    cost: 200,
    desc: '经验获取 +22%，且每局额外获得 +1 次升级刷新机会。',
  },
  {
    id: 'judgement_echo',
    name: '裁决回响',
    icon: '🔔',
    iconUrl: './assets/icons/judgement_echo.png',
    tag: '觉醒加速',
    cost: 240,
    desc: '「羽翼解放」能量充能效率提升 35%。',
  },
  {
    id: 'seraph_greed',
    name: '炽天贪欲',
    icon: '👑',
    iconUrl: './assets/icons/seraph_greed.png',
    tag: '高危高赏',
    cost: 260,
    desc: '魔物生命提升 15%，但本局结算圣羽产出额外 +35%。',
  },
];

export function getStigmaById(id) {
  return STIGMATA.find((s) => s.id === id) || null;
}
