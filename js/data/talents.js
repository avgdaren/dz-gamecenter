/**
 * 局外圣殿天赋树（消耗圣羽永久强化，支持免费重置）
 */
export const TALENTS = [
  {
    id: 'might',
    name: '圣光之力',
    icon: '⚔️',
    maxLevel: 5,
    baseCost: 45,
    costStep: 55,
    perLevel: 0.07,
    desc: '每级永久提升 7% 全部武器伤害。',
  },
  {
    id: 'maxHp',
    name: '圣体护佑',
    icon: '❤️',
    maxLevel: 5,
    baseCost: 40,
    costStep: 50,
    perLevel: 18,
    desc: '每级永久提升 18 点最大生命值。',
  },
  {
    id: 'moveSpeed',
    name: '疾风羽翼',
    icon: '🪽',
    maxLevel: 5,
    baseCost: 40,
    costStep: 50,
    perLevel: 0.04,
    desc: '每级永久提升 4% 移动速度。',
  },
  {
    id: 'cooldown',
    name: '急速祈祷',
    icon: '⏱️',
    maxLevel: 5,
    baseCost: 55,
    costStep: 65,
    perLevel: -0.035,
    desc: '每级永久减少 3.5% 武器冷却时间。',
  },
  {
    id: 'pickup',
    name: '圣洁磁力',
    icon: '🧲',
    maxLevel: 5,
    baseCost: 35,
    costStep: 45,
    perLevel: 0.16,
    desc: '每级永久增加 16% 经验圣晶拾取范围。',
  },
  {
    id: 'greed',
    name: '圣羽恩赐',
    icon: '🪶',
    maxLevel: 5,
    baseCost: 55,
    costStep: 65,
    perLevel: 0.12,
    desc: '每级永久提升 12% 结算获得的圣羽数量。',
  },
  {
    id: 'reroll',
    name: '命运重铸',
    icon: '🔄',
    maxLevel: 3,
    baseCost: 80,
    costStep: 110,
    perLevel: 1,
    desc: '每级增加 1 次局内升级刷新构筑的机会（默认自带 1 次）。',
  },
];

export function getTalentCost(talent, currentLevel) {
  return Math.round(talent.baseCost + currentLevel * talent.costStep + currentLevel * currentLevel * 15);
}
