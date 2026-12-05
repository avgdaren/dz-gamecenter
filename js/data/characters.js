export const MAX_CHAR_STAR = 5;
export const STAR_UPGRADE_COSTS = {
  1: 90,
  2: 180,
  3: 300,
  4: 480,
};

/**
 * 角色数据表（已接入透明底 PNG 立绘与战斗 Q 版精灵）
 */
export const CHARACTERS = [
  {
    id: 'seraphina',
    name: '塞拉菲娜',
    title: '炽天使',
    icon: '🪽',
    themeColor: '#f6d57a',
    accentColor: '#7ce8ff',
    wingColor: '#fff2bf',
    desc: '圣殿最耀眼的六翼炽天使，擅长高速连射圣光羽刃，灵活优雅地撕裂深渊潮汐。',
    startWeapon: 'feather_blade',
    unlockCost: 0,
    portraitUrl: './assets/characters/seraphina.webp',
    spriteUrl: './assets/characters/seraphina_sprite.png?v=3',
    starPerks: {
      3: '3★ 质变：开局初始武器「圣光羽刃」直接 LV.2',
      5: '5★ 质变：「六翼炽天裁决」持续 +2 秒，光羽齐射增至 12 方向',
    },
    stats: {
      maxHp: 110,
      moveSpeed: 215,
      might: 1.05,
      cooldown: 0.95,
      area: 1.0,
      pickupRange: 95,
      critChance: 0.1,
    },
    ultimate: {
      id: 'seraph_liberation',
      name: '六翼炽天裁决',
      quote: '「以六翼圣光之名，净化一切深渊！」',
      duration: 7,
      desc: '7秒内攻击速度大幅提升，并持续向四周倾泻炽天光羽',
    },
  },
  {
    id: 'michael',
    name: '米迦勒',
    title: '裁决天使',
    icon: '⚡',
    themeColor: '#7ce8ff',
    accentColor: '#b694ff',
    wingColor: '#c9f3ff',
    desc: '执掌天界雷霆与裁决之剑的战天使，拥有惊人的范围打击力与暴击爆发。',
    startWeapon: 'thunder_lance',
    unlockCost: 350,
    portraitUrl: './assets/characters/michael.webp',
    spriteUrl: './assets/characters/michael_sprite.png?v=3',
    starPerks: {
      3: '3★ 质变：暴击伤害倍率提升至 205%（原 175%）',
      5: '5★ 质变：「终焉圣剑降临」冲击波范围 +30% 并额外降下 4 道圣雷',
    },
    stats: {
      maxHp: 130,
      moveSpeed: 200,
      might: 1.18,
      cooldown: 1.0,
      area: 1.18,
      pickupRange: 90,
      critChance: 0.18,
    },
    ultimate: {
      id: 'michael_judgement',
      name: '终焉圣剑降临',
      quote: '「罪孽已定，接受天界的终极裁决吧！」',
      duration: 5,
      desc: '召唤圣剑冲击波重创周围所有魔物，5秒内暴击率大幅提升',
    },
  },
  {
    id: 'raphael',
    name: '拉斐尔',
    title: '圣咏天使',
    icon: '✨',
    themeColor: '#7ef7c5',
    accentColor: '#f6d57a',
    wingColor: '#d4ffe9',
    desc: '温柔却不可动摇的治愈与守护天使，以圣咏光环持续净化近身魔物。',
    startWeapon: 'holy_aura',
    unlockCost: 550,
    portraitUrl: './assets/characters/raphael.webp',
    spriteUrl: './assets/characters/raphael_sprite.png?v=3',
    starPerks: {
      3: '3★ 质变：每局获得 1 次濒死圣光护佑（保留 35% 生命并清场）',
      5: '5★ 质变：「永恒治愈圣域」期间全武器伤害 +30%、冷却加速 20%',
    },
    stats: {
      maxHp: 145,
      moveSpeed: 205,
      might: 1.0,
      cooldown: 0.96,
      area: 1.15,
      pickupRange: 115,
      critChance: 0.08,
    },
    ultimate: {
      id: 'raphael_sanctuary',
      name: '永恒治愈圣域',
      quote: '「圣光会庇佑每一颗不屈的灵魂。」',
      duration: 6,
      desc: '立刻恢复 50% 最大生命，6秒内进入圣域无敌并持续击退魔物',
    },
  },
  {
    id: 'gabriel',
    name: '加百列',
    title: '迅捷天使',
    icon: '🌪️',
    themeColor: '#90f2ff',
    accentColor: '#ffe38e',
    wingColor: '#dcfbff',
    desc: '司掌天界神谕与疾风的传令天使，机动性与冷却缩减冠绝群翼。',
    startWeapon: 'sacred_cross',
    unlockCost: 700,
    portraitUrl: './assets/characters/gabriel.webp',
    spriteUrl: './assets/characters/gabriel_sprite.png',
    starPerks: {
      3: '3★ 质变：移动速度额外 +12%，拾取范围 +30%',
      5: '5★ 质变：「疾风神谕时刻」期间全武器冷却再缩减 35%',
    },
    stats: {
      maxHp: 105,
      moveSpeed: 238,
      might: 1.04,
      cooldown: 0.88,
      area: 1.05,
      pickupRange: 125,
      critChance: 0.14,
    },
    ultimate: {
      id: 'gabriel_gale',
      name: '疾风神谕时刻',
      quote: '「神谕已至，无人能追上圣风的轨迹！」',
      duration: 6,
      desc: '6秒内移速与攻速爆发提升，周身席卷神圣飓风击退并重创魔物',
    },
  },
  {
    id: 'lucifer',
    name: '路西菲尔',
    title: '堕落天使',
    icon: '🖤',
    themeColor: '#d47cff',
    accentColor: '#ff4d79',
    wingColor: '#9c52d9',
    desc: '曾居晨星之位的堕落使徒，以极致暴击与深渊黑羽收割战场。',
    startWeapon: 'abyss_feather',
    unlockCost: 900,
    portraitUrl: './assets/characters/lucifer.webp',
    spriteUrl: './assets/characters/lucifer_sprite.png',
    starPerks: {
      3: '3★ 质变：基础暴击率 +10%，暴击伤害提升至 195%',
      5: '5★ 质变：「黑翼深渊风暴」瞬间吸取全图圣晶并触发双倍暗影爆破',
    },
    stats: {
      maxHp: 115,
      moveSpeed: 210,
      might: 1.24,
      cooldown: 0.94,
      area: 1.08,
      pickupRange: 95,
      critChance: 0.22,
    },
    ultimate: {
      id: 'lucifer_abyss',
      name: '黑翼深渊风暴',
      quote: '「连圣光都畏惧的深渊，就由我亲手吞噬。」',
      duration: 5,
      desc: '瞬间释放全屏暗影冲击波并吸取全图圣晶，5秒内攻击倍率大幅飙升',
    },
  },
];

export function getCharacterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

export function buildCharacterSvg(char) {
  const main = char.themeColor || '#f6d57a';
  return `<div style="font-size:72px;line-height:1;color:${main}">${char.icon}</div>`;
}
