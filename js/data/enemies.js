/**
 * 机制型怪物、精英与多阶段 Boss 数据表
 */
export const ENEMIES = {
  imp: {
    id: 'imp',
    name: '深渊小恶魔',
    hp: 36,
    speed: 86,
    damage: 10,
    radius: 14,
    exp: 5,
    color: '#7c5cff',
    eyeColor: '#ff70a6',
    shape: 'imp',
    spriteUrl: './assets/enemies/imp.png',
    behavior: 'chase',
  },
  bat: {
    id: 'bat',
    name: '暗影蝠群',
    hp: 26,
    speed: 128,
    damage: 8,
    radius: 12,
    exp: 4,
    color: '#4e3f78',
    eyeColor: '#ff5277',
    shape: 'bat',
    spriteUrl: './assets/enemies/bat.png',
    behavior: 'chase',
  },
  hound: {
    id: 'hound',
    name: '暗影冲锋猎手',
    hp: 68,
    speed: 108,
    damage: 16,
    radius: 15,
    exp: 11,
    color: '#c94b7d',
    eyeColor: '#ffe77a',
    shape: 'hound',
    spriteUrl: './assets/enemies/hound.png',
    behavior: 'charger', // 靠近后红线蓄力突进
    chargeRange: 300,
    chargeSpeed: 430,
  },
  cultist: {
    id: 'cultist',
    name: '猩红咏唱者',
    hp: 96,
    speed: 78,
    damage: 15,
    radius: 17,
    exp: 15,
    color: '#a8385d',
    eyeColor: '#7ce8ff',
    shape: 'cultist',
    spriteUrl: './assets/enemies/cultist.png',
    behavior: 'ranged', // 中距离发射深渊弹幕
    shootRange: 360,
    shootCooldown: 2.6,
    bulletSpeed: 235,
  },
  bomber: {
    id: 'bomber',
    name: '深渊自爆魔',
    hp: 74,
    speed: 118,
    damage: 28,
    radius: 16,
    exp: 14,
    color: '#ff6f3c',
    eyeColor: '#fff5b8',
    shape: 'bomber',
    spriteUrl: './assets/enemies/bomber.png',
    behavior: 'exploder', // 靠近展开红圈倒计时自爆
    explodeTriggerDist: 92,
    explodeRadius: 108,
  },
  gargoyle: {
    id: 'gargoyle',
    name: '堕落重甲卫士',
    hp: 260,
    speed: 68,
    damage: 22,
    radius: 23,
    exp: 24,
    color: '#6b6f85',
    eyeColor: '#ff965a',
    shape: 'knight',
    spriteUrl: './assets/enemies/gargoyle.png',
    behavior: 'chase',
    knockbackResist: 0.78, // 高抗击退
  },
  elite_fallen: {
    id: 'elite_fallen',
    name: '堕落使徒·精英',
    hp: 880,
    speed: 92,
    damage: 26,
    radius: 29,
    exp: 65,
    color: '#e03c75',
    eyeColor: '#fff0a8',
    shape: 'elite',
    spriteUrl: './assets/enemies/elite_fallen.png',
    behavior: 'elite_caster', // 周期释放扇形弹幕
    knockbackResist: 0.7,
    isElite: true,
    dropsChest: true,
  },
  boss_abyss_lord: {
    id: 'boss_abyss_lord',
    name: '深渊堕落领主 · 萨麦尔',
    hp: 45000,
    speed: 98,
    damage: 36,
    radius: 60,
    exp: 400,
    color: '#ff2454',
    eyeColor: '#fff4c2',
    shape: 'boss',
    spriteUrl: './assets/enemies/boss_abyss_lord.png',
    behavior: 'boss', // 三技能循环 + 50% 血量强制无敌转场二阶段狂暴
    knockbackResist: 1.0,
    isBoss: true,
    dropsChest: true,
  },
};

export const GAME_MODES = {
  standard: {
    id: 'standard',
    name: '标准模式',
    durationSec: 240, // 4 分钟高密度黄金单局
    hpMult: 1.0,
    damageMult: 1.0,
    speedMult: 1.0,
    spawnRateMult: 1.0,
    bossMult: 1.0,
    featherBonus: 1.0,
    desc: '4 分钟零垃圾时间冲刺，紧凑精英波次，终局 Boss 史诗压轴',
  },
  hard: {
    id: 'hard',
    name: '困难模式 · HARD',
    durationSec: 480, // 8 分钟高压挑战
    hpMult: 1.65,
    damageMult: 1.45,
    speedMult: 1.14,
    spawnRateMult: 0.82,
    bossMult: 1.75,
    featherBonus: 1.85,
    desc: '8 分钟高难高压试炼，魔物血量/伤害/移速/密度全面上调，圣羽回报 ×1.85',
  },
};

export function getModeById(id) {
  if (id === 'endurance') return GAME_MODES.hard;
  return GAME_MODES[id] || GAME_MODES.standard;
}

/**
 * 地图配置（波次时间基于标准 6 分钟比例 progress: 0 ~ 1，自动适配 6 分钟与 15 分钟模式）
 */
export const STAGES = [
  {
    id: 'cathedral_yard',
    name: '失落圣堂外苑',
    desc: '开阔的圣殿石板广场，适合快速构筑与练习走位躲避弹幕。',
    difficulty: 1.0,
    featherBonus: 1.0,
    bgColor: '#101528',
    floorTextureUrl: './assets/maps/cathedral_floor.webp',
    tileLineColor: 'rgba(246, 213, 122, 0.08)',
    tileAccentColor: 'rgba(124, 232, 255, 0.05)',
    waves: [
      { progress: 0.0, label: '第 1 波 · 圣域初临', interval: 1.32, count: 2, pool: ['imp', 'bat'] },
      { progress: 0.16, label: '第 2 波 · 猎手突袭', interval: 0.88, count: 3, pool: ['imp', 'bat', 'hound'] },
      { progress: 0.34, label: '第 3 波 · 猩红咏唱', interval: 0.6, count: 5, pool: ['bat', 'hound', 'cultist', 'bomber'] },
      { progress: 0.54, label: '第 4 波 · 重甲压境', interval: 0.5, count: 6, pool: ['hound', 'cultist', 'bomber', 'gargoyle'] },
      { progress: 0.74, label: '第 5 波 · 深渊狂潮', interval: 0.4, count: 7, pool: ['cultist', 'bomber', 'gargoyle', 'hound'] },
      { progress: 0.88, label: '第 6 波 · 终末前夜', interval: 0.34, count: 8, pool: ['gargoyle', 'cultist', 'bomber', 'hound'] },
    ],
    eliteProgress: [0.22, 0.45, 0.68, 0.86],
    ringProgress: [0.32, 0.6, 0.82],
  },
  {
    id: 'blood_belfry',
    name: '血月钟楼回廊',
    desc: '血月笼罩的猩红圣堂，冲锋怪与弹幕怪更密集，圣羽产出 +35%。',
    difficulty: 1.28,
    featherBonus: 1.35,
    bgColor: '#1b1020',
    floorTextureUrl: './assets/maps/blood_belfry_floor.webp',
    tileLineColor: 'rgba(255, 91, 119, 0.1)',
    tileAccentColor: 'rgba(246, 213, 122, 0.05)',
    waves: [
      { progress: 0.0, label: '第 1 波 · 血月升起', interval: 1.15, count: 2, pool: ['bat', 'imp'] },
      { progress: 0.18, label: '第 2 波 · 猩红弹雨', interval: 0.76, count: 3, pool: ['hound', 'cultist', 'bat'] },
      { progress: 0.38, label: '第 3 波 · 爆裂围城', interval: 0.52, count: 5, pool: ['cultist', 'bomber', 'hound', 'gargoyle'] },
      { progress: 0.6, label: '第 4 波 · 血色重甲', interval: 0.42, count: 7, pool: ['gargoyle', 'cultist', 'bomber'] },
      { progress: 0.8, label: '第 5 波 · 永夜深渊', interval: 0.34, count: 8, pool: ['gargoyle', 'cultist', 'bomber', 'hound'] },
    ],
    eliteProgress: [0.2, 0.42, 0.65, 0.84],
    ringProgress: [0.28, 0.55, 0.78],
  },
];

export function getStageById(id) {
  return STAGES.find((s) => s.id === id) || STAGES[0];
}
