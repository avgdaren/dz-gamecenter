export const MAX_CHAR_STAR = 5;
export const STAR_UPGRADE_COSTS = {
  1: 90,
  2: 180,
  3: 300,
  4: 480,
};

/**
 * 角色数据表（支持后续直接通过 portraitUrl 替换高清二次元 PNG 立绘）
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
    portraitUrl: './assets/characters/seraphina.jpg',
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
    portraitUrl: './assets/characters/michael.jpg?v=2',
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
    portraitUrl: './assets/characters/raphael.jpg?v=2',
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
];

export function getCharacterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

/**
 * 为尚未配置外部 PNG 立绘的角色生成高颜值圣洁奇幻 SVG 立绘
 */
export function buildCharacterSvg(char) {
  const main = char.themeColor || '#f6d57a';
  const accent = char.accentColor || '#7ce8ff';
  const wing = char.wingColor || '#fff2bf';
  return `
    <svg viewBox="0 0 260 280" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="bgGlow_${char.id}" cx="50%" cy="42%" r="50%">
          <stop offset="0%" stop-color="${main}" stop-opacity="0.45"/>
          <stop offset="65%" stop-color="${accent}" stop-opacity="0.12"/>
          <stop offset="100%" stop-color="${main}" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="wingGrad_${char.id}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.96"/>
          <stop offset="55%" stop-color="${wing}" stop-opacity="0.88"/>
          <stop offset="100%" stop-color="${accent}" stop-opacity="0.58"/>
        </linearGradient>
        <linearGradient id="robeGrad_${char.id}" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#f9fbff"/>
          <stop offset="55%" stop-color="#dbe6ff"/>
          <stop offset="100%" stop-color="${main}" stop-opacity="0.9"/>
        </linearGradient>
      </defs>
      <circle cx="130" cy="126" r="112" fill="url(#bgGlow_${char.id})"/>
      <!-- 圣洁光环 -->
      <ellipse cx="130" cy="52" rx="46" ry="12" fill="none" stroke="${main}" stroke-width="3.5" opacity="0.95"/>
      <ellipse cx="130" cy="52" rx="34" ry="8" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.8"/>
      <!-- 左翼 -->
      <path d="M112 126 C72 86, 22 72, 16 112 C34 114, 52 120, 68 134 C40 132, 22 146, 30 172 C56 164, 80 156, 108 152 Z"
            fill="url(#wingGrad_${char.id})" stroke="#ffffff" stroke-opacity="0.65" stroke-width="1.5"/>
      <!-- 右翼 -->
      <path d="M148 126 C188 86, 238 72, 244 112 C226 114, 208 120, 192 134 C220 132, 238 146, 230 172 C204 164, 180 156, 152 152 Z"
            fill="url(#wingGrad_${char.id})" stroke="#ffffff" stroke-opacity="0.65" stroke-width="1.5"/>
      <!-- 秀发后层 -->
      <path d="M98 92 C90 132, 92 170, 106 192 L154 192 C168 170, 170 132, 162 92 Z" fill="${main}" opacity="0.72"/>
      <!-- 圣洁长裙 -->
      <path d="M108 136 L152 136 L176 244 C150 256, 110 256, 84 244 Z" fill="url(#robeGrad_${char.id})" stroke="${main}" stroke-width="2"/>
      <!-- 胸口圣徽 -->
      <polygon points="130,144 140,158 130,172 120,158" fill="${main}" stroke="#fff" stroke-width="1.5"/>
      <!-- 头部与二次元轮廓 -->
      <circle cx="130" cy="96" r="27" fill="#fff2e8" stroke="${main}" stroke-width="1.8"/>
      <!-- 刘海 -->
      <path d="M102 92 C106 64, 154 64, 158 92 C146 80, 138 92, 130 82 C122 92, 114 80, 102 92 Z" fill="${main}"/>
      <!-- 双眼 -->
      <ellipse cx="120" cy="99" rx="3.4" ry="4.6" fill="#27325c"/>
      <ellipse cx="140" cy="99" rx="3.4" ry="4.6" fill="#27325c"/>
      <circle cx="121.2" cy="97.5" r="1.4" fill="#ffffff"/>
      <circle cx="141.2" cy="97.5" r="1.4" fill="#ffffff"/>
      <!-- 星芒装饰 -->
      <path d="M52 58 L55 66 L63 69 L55 72 L52 80 L49 72 L41 69 L49 66 Z" fill="${main}" opacity="0.9"/>
      <path d="M210 66 L212 72 L218 74 L212 76 L210 82 L208 76 L202 74 L208 72 Z" fill="${accent}" opacity="0.9"/>
    </svg>
  `;
}
