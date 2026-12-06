import { WEAPONS } from '../data/weapons.js';
import { getStigmaById } from '../data/stigmata.js';

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * 离屏 Canvas 生成高清二次元战报卡片（800 x 1000）
 */
export async function generateReportPoster(report, username = '圣域旅人') {
  const portraitImg = await loadImage(report.character?.portraitUrl);
  const W = 800;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. 深邃星穹背景
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0d1226');
  bg.addColorStop(0.5, '#171d3c');
  bg.addColorStop(1, '#090c1a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 圣光顶辉
  const glow = ctx.createRadialGradient(400, 170, 20, 400, 170, 340);
  glow.addColorStop(0, 'rgba(246, 213, 122, 0.28)');
  glow.addColorStop(0.6, 'rgba(124, 232, 255, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 外层烫金边框
  ctx.strokeStyle = 'rgba(246, 213, 122, 0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = 'rgba(124, 232, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(34, 34, W - 68, H - 68);

  // 2. 标题栏
  ctx.fillStyle = '#f6d57a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('✦ ANGEL SURVIVORS · 天使幸存者 战报 ✦', 56, 78);

  ctx.fillStyle = '#a9b4d4';
  ctx.font = '16px sans-serif';
  ctx.fillText(`玩家：${username}  |  战场：${report.stage.name}`, 56, 110);

  // 右上评级徽章
  const rank = report.rank || 'A';
  ctx.save();
  ctx.fillStyle = 'rgba(246, 213, 122, 0.16)';
  ctx.strokeStyle = '#f6d57a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(654, 54, 88, 88, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff2be';
  ctx.font = '900 50px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rank, 698, 102);
  ctx.restore();

  // 3. 出战角色圣徽区
  ctx.save();
  ctx.fillStyle = 'rgba(12, 16, 34, 0.72)';
  ctx.strokeStyle = 'rgba(246, 213, 122, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(56, 146, W - 112, 160, 18);
  ctx.fill();
  ctx.stroke();

  // 角色立绘缩略卡片（若无图片则回退圣环图标）
  if (portraitImg) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(74, 158, 118, 136, 14);
    ctx.clip();
    const imgRatio = portraitImg.width / portraitImg.height;
    const boxRatio = 118 / 136;
    let drawW = 118;
    let drawH = 136;
    let dx = 74;
    let dy = 158;
    if (imgRatio > boxRatio) {
      drawW = 136 * imgRatio;
      dx = 74 - (drawW - 118) / 2;
    } else {
      drawH = 118 / imgRatio;
      dy = 158 - (drawH - 136) * 0.18;
    }
    ctx.drawImage(portraitImg, dx, dy, drawW, drawH);
    ctx.restore();
    ctx.strokeStyle = report.character.themeColor || '#f6d57a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(74, 158, 118, 136, 14);
    ctx.stroke();
  } else {
    ctx.strokeStyle = report.character.themeColor || '#f6d57a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(146, 226, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(report.character.icon, 146, 228);
  }

  ctx.textAlign = 'left';
  const starStr = '★'.repeat(report.charStar || 1) + '☆'.repeat(5 - (report.charStar || 1));
  ctx.fillStyle = '#7ce8ff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(`${report.character.title}  ${starStr}`, 222, 186);
  ctx.fillStyle = '#fff5d1';
  ctx.font = '900 32px sans-serif';
  ctx.fillText(report.character.name, 222, 224);

  const stigmaNames = (report.equippedStigmata || [])
    .map((id) => getStigmaById(id))
    .filter(Boolean)
    .map((s) => `${s.icon}${s.name}`)
    .join(' · ');
  ctx.fillStyle = '#f6d57a';
  ctx.font = '14px sans-serif';
  ctx.fillText(stigmaNames ? `圣痕：${stigmaNames}` : '圣痕：未装配', 222, 254);

  ctx.fillStyle = '#a9b4d4';
  ctx.font = '14px sans-serif';
  ctx.fillText(
    report.victory ? '✦ 成功净化深渊领主，荣登圣域凯旋！' : '✦ 于无尽深渊潮汐中奋战至最后一刻',
    222,
    282
  );
  ctx.restore();

  // 4. 四项核心指标卡片
  const metrics = [
    { label: '生存时长', value: formatTime(report.elapsed) },
    { label: '净化魔物', value: String(report.kills) },
    { label: '最终等级', value: `LV.${report.level}` },
    { label: '获得圣羽', value: `+${report.feathersEarned}` },
  ];
  metrics.forEach((m, idx) => {
    const x = 56 + idx * 176;
    const y = 330;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = 'rgba(173, 198, 255, 0.2)';
    ctx.beginPath();
    ctx.roundRect(x, y, 160, 92, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a9b4d4';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(m.label, x + 80, y + 32);
    ctx.fillStyle = '#ffe89e';
    ctx.font = '900 28px sans-serif';
    ctx.fillText(m.value, x + 80, y + 70);
  });

  // 5. 武器伤害统计（DPS 条形图）
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ce8ff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('⚔️ 最终武器构筑 & 伤害统计', 56, 474);

  // 预加载武器图标
  const sortedWeapons = [...report.weapons].sort((a, b) => b.damage - a.damage).slice(0, 6);
  const weaponIcons = await Promise.all(
    sortedWeapons.map((w) => loadImage(WEAPONS[w.id]?.iconUrl))
  );
  const maxDmg = Math.max(1, sortedWeapons[0]?.damage || 1);

  sortedWeapons.forEach((w, idx) => {
    const def = WEAPONS[w.id] || { name: w.id, icon: '✦', isEvolved: false };
    const wIconImg = weaponIcons[idx];
    const rowY = 502 + idx * 64;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.beginPath();
    ctx.roundRect(56, rowY, W - 112, 52, 12);
    ctx.fill();

    if (wIconImg) {
      ctx.drawImage(wIconImg, 68, rowY + 10, 32, 32);
    } else {
      ctx.font = '24px sans-serif';
      ctx.fillText(def.icon, 72, rowY + 34);
    }

    ctx.fillStyle = def.isEvolved ? '#ffe48a' : '#f6f7ff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(`${def.name}${def.isEvolved ? ' ★超武' : ` LV.${w.level}`}`, 110, rowY + 33);

    // 条形图
    const barX = 330;
    const barW = 290;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(barX, rowY + 20, barW, 14, 7);
    ctx.fill();

    const fillW = Math.max(10, (w.damage / maxDmg) * barW);
    const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    barGrad.addColorStop(0, def.isEvolved ? '#f6d57a' : '#7ce8ff');
    barGrad.addColorStop(1, def.isEvolved ? '#ff9fe5' : '#b694ff');
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(barX, rowY + 20, fillW, 14, 7);
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe89e';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(w.damage.toLocaleString(), W - 74, rowY + 33);
    ctx.textAlign = 'left';
  });

  // 6. 底部水印
  ctx.fillStyle = 'rgba(169, 180, 212, 0.72)';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DISCUZ 游戏中心 · 《天使幸存者》专属战绩卡片', W / 2, H - 52);

  return canvas.toDataURL('image/png');
}
