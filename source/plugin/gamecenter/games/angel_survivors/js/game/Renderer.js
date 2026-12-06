import { WEAPONS } from '../data/weapons.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 0;
    this.height = 0;

    // 图片、无缝平铺纹理与离屏光影缓存
    this.imageCache = new Map();
    this.patternCache = new Map();
    this.vignetteCache = new Map();
    this.godRayCache = new Map();
    this.viewBounds = { left: 0, right: 0, top: 0, bottom: 0 };
    this.ambientMotes = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      size: 1.4 + Math.random() * 2.6,
      speedY: 0.015 + Math.random() * 0.03,
      phase: Math.random() * Math.PI * 2,
      parallax: 0.25 + Math.random() * 0.45,
    }));
    this.playerTrail = [];

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    // 限制战斗画布最大 DPR 为 1.35，高分屏下 GPU 像素填充开销直降 55% 且清晰度几乎无损
    const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.vignetteCache.clear();
    this.godRayCache.clear();
  }

  _getImage(url) {
    if (!url) return null;
    if (this.imageCache.has(url)) {
      const entry = this.imageCache.get(url);
      return entry.loaded ? entry.img : null;
    }
    const img = new Image();
    const entry = { img, loaded: false };
    this.imageCache.set(url, entry);
    img.onload = () => {
      entry.loaded = true;
      this.patternCache.delete(url);
    };
    img.onerror = () => {
      entry.loaded = false;
    };
    img.src = url;
    return null;
  }

  /**
   * 通用精灵绘制器：自动兼容单帧静图 (1:1) 与横向多帧序列帧精灵表 (如 4 帧 512x128)
   */
  _drawSpriteFrame(ctx, img, drawSize, animTime, fps = 8) {
    if (img.width >= img.height * 1.8) {
      const frames = Math.max(2, Math.round(img.width / img.height));
      const frameW = img.width / frames;
      const idx = Math.floor(animTime * fps) % frames;
      ctx.drawImage(
        img,
        idx * frameW,
        0,
        frameW,
        img.height,
        -drawSize / 2,
        -drawSize / 2,
        drawSize,
        drawSize
      );
    } else {
      ctx.drawImage(img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    }
  }

  _getFloorPattern(url, tileSize = 260) {
    if (!url) return null;
    if (this.patternCache.has(url)) return this.patternCache.get(url);
    const img = this._getImage(url);
    if (!img) return null;

    // 预缩放到合适尺度的离屏画布，保证平铺细腻且 60FPS 零开销
    const off = document.createElement('canvas');
    off.width = tileSize;
    off.height = tileSize;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0, tileSize, tileSize);
    // 叠加轻微暗色调滤镜，确保高亮弹幕与红圈预警清晰易读
    octx.fillStyle = 'rgba(7, 10, 22, 0.34)';
    octx.fillRect(0, 0, tileSize, tileSize);

    const pattern = this.ctx.createPattern(off, 'repeat');
    this.patternCache.set(url, pattern);
    return pattern;
  }

  render(world, input) {
    const ctx = this.ctx;
    if (!world) {
      ctx.fillStyle = '#0d1020';
      ctx.fillRect(0, 0, this.width, this.height);
      return;
    }

    const shakeX = world.camera.shake ? (Math.random() - 0.5) * world.camera.shake * 2 : 0;
    const shakeY = world.camera.shake ? (Math.random() - 0.5) * world.camera.shake * 2 : 0;
    const camX = world.camera.x + shakeX;
    const camY = world.camera.y + shakeY;

    // 计算当前视野剔除边界（带 120px 缓冲）
    const halfW = this.width * 0.5 + 120;
    const halfH = this.height * 0.5 + 120;
    this.viewBounds.left = camX - halfW;
    this.viewBounds.right = camX + halfW;
    this.viewBounds.top = camY - halfH;
    this.viewBounds.bottom = camY + halfH;

    // 更新玩家移动光羽残影
    const p = world.player;
    if (Math.hypot(p.vx, p.vy) > 25 && Math.random() < 0.45) {
      this.playerTrail.push({
        x: p.x + (Math.random() - 0.5) * 18,
        y: p.y + (Math.random() - 0.5) * 18,
        life: 0.42,
        maxLife: 0.42,
        color: p.character.themeColor || '#ffe89e',
      });
      if (this.playerTrail.length > 26) this.playerTrail.shift();
    }
    for (let i = this.playerTrail.length - 1; i >= 0; i--) {
      this.playerTrail[i].life -= 0.016;
      if (this.playerTrail[i].life <= 0) this.playerTrail.splice(i, 1);
    }

    // 1. 手绘无缝圣殿石板地板
    this._drawBackground(ctx, world.stage, camX, camY);

    ctx.save();
    ctx.translate(this.width / 2 - camX, this.height / 2 - camY);

    // 1.5 世界宏大地标与场景建筑层（祭坛法阵、圣殿断柱、血月花窗投影、猩红火盆）
    this._drawWorldLandmarks(ctx, world, camX, camY);

    // 2. 圣咏光环（六芒星圣殿法阵）与地面红圈预警
    this._drawAuras(ctx, world);
    this._drawHazards(ctx, world);

    // 3. 可破坏圣光烛台
    this._drawCandles(ctx, world);

    // 4. 经验圣晶与宝箱掉落
    this._drawGems(ctx, world);
    this._drawPickups(ctx, world);

    // 5. 怪物与冲锋预警线
    this._drawChargeLines(ctx, world);
    this._drawEnemies(ctx, world);

    // 6. 玩家圣光尾迹与天使角色
    this._drawPlayerTrail(ctx);
    this._drawPlayer(ctx, world);

    // 7. 环绕星辉武器、己方弹幕、巨型Boss置顶渲染与敌方弹幕
    this._drawOrbits(ctx, world);
    this._drawProjectiles(ctx, world);
    this._drawBossOverlay(ctx, world);
    this._drawEnemyProjectiles(ctx, world);

    // 8. 圣光特效、粒子与伤害飘字
    this._drawEffects(ctx, world);
    this._drawParticles(ctx, world);
    this._drawDamageTexts(ctx, world);

    ctx.restore();

    // 9. 前景体积光束 + 视差微尘 + 离屏暗角 + Boss屏幕边缘指示箭头
    this._drawGodRays(ctx, world, camX);
    this._drawAmbientMotes(ctx, world, camX, camY);
    this._drawVignette(ctx, world);
    this._drawBossIndicator(ctx, world, camX, camY);

    // 10. 移动端/触屏虚拟摇杆
    if (input?.joystick.active) {
      this._drawJoystick(ctx, input.joystick);
    }
  }

  _drawBackground(ctx, stage, camX, camY) {
    const pattern = this._getFloorPattern(stage.floorTextureUrl, 280);
    if (pattern) {
      ctx.save();
      const ox = -((camX % 280) + 280) % 280;
      const oy = -((camY % 280) + 280) % 280;
      ctx.translate(ox, oy);
      ctx.fillStyle = pattern;
      ctx.fillRect(-280, -280, this.width + 560, this.height + 560);
      ctx.restore();
      return;
    }

    // 纹理加载前的回退渲染
    ctx.fillStyle = stage.bgColor || '#101528';
    ctx.fillRect(0, 0, this.width, this.height);
    const tile = 96;
    const offsetX = -((camX % tile) + tile) % tile;
    const offsetY = -((camY % tile) + tile) % tile;
    ctx.strokeStyle = stage.tileLineColor || 'rgba(246, 213, 122, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < this.width + tile; x += tile) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = offsetY; y < this.height + tile; y += tile) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();
  }

  _hashCell(cx, cy) {
    let n = Math.imul(cx, 374761393) + Math.imul(cy, 668265263);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  /**
   * 确定性世界地标层：按 520x520 世界区块生成独具辨识度的圣殿/血月建筑与地面光影
   */
  _drawWorldLandmarks(ctx, world, camX, camY) {
    const cell = 520;
    const isBlood = world.stage.id === 'blood_belfry';
    const minCx = Math.floor((camX - this.width * 0.65) / cell);
    const maxCx = Math.floor((camX + this.width * 0.65) / cell);
    const minCy = Math.floor((camY - this.height * 0.65) / cell);
    const maxCy = Math.floor((camY + this.height * 0.65) / cell);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const h = this._hashCell(cx, cy);
        const h2 = this._hashCell(cx + 17, cy - 31);
        const wx = cx * cell + (0.25 + h * 0.5) * cell;
        const wy = cy * cell + (0.25 + h2 * 0.5) * cell;

        if (h < 0.34) {
          // 巨型地面投影地标（圣殿祭坛玫瑰法阵 / 血月哥特花窗光影）
          this._drawGrandFloorEmblem(ctx, wx, wy, isBlood, world.elapsed);
        } else if (h < 0.72) {
          // 立体石柱 / 猩红火盆与斜影
          this._drawPillarOrBrazier(ctx, wx, wy, isBlood, world.elapsed, cx + cy);
        } else {
          // 嵌地圣光石灯 / 暗红裂隙阵眼
          this._drawFloorLantern(ctx, wx, wy, isBlood, world.elapsed, cx * 3 + cy);
        }
      }
    }
  }

  _drawGrandFloorEmblem(ctx, x, y, isBlood, elapsed) {
    ctx.save();
    ctx.translate(x, y);
    const pulse = 0.85 + Math.sin(elapsed * 1.4 + x * 0.01) * 0.15;

    if (isBlood) {
      // 血月哥特花窗地面光影投影
      const grad = ctx.createRadialGradient(0, 0, 15, 0, 0, 145);
      grad.addColorStop(0, `rgba(255, 56, 100, ${0.14 * pulse})`);
      grad.addColorStop(0.65, `rgba(170, 26, 70, ${0.08 * pulse})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 145, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 92, 130, ${0.22 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();

      // 8 片哥特花瓣放射纹
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26);
        ctx.lineTo(Math.cos(a) * 118, Math.sin(a) * 118);
        ctx.stroke();
      }
    } else {
      // 失落圣堂金色大祭坛地画
      const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, 150);
      grad.addColorStop(0, `rgba(246, 213, 122, ${0.12 * pulse})`);
      grad.addColorStop(0.6, `rgba(124, 232, 255, ${0.06 * pulse})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 150, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(246, 213, 122, ${0.22 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 122, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 十二放射圣芒
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
        ctx.lineTo(Math.cos(a) * 122, Math.sin(a) * 122);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawPillarOrBrazier(ctx, x, y, isBlood, elapsed, seed) {
    ctx.save();
    ctx.translate(x, y);

    // 立体斜向长投射暗影（奠定场景光影方向：左上照向右下）
    ctx.fillStyle = 'rgba(3, 5, 14, 0.45)';
    ctx.beginPath();
    ctx.ellipse(24, 22, 34, 18, 0.42, 0, Math.PI * 2);
    ctx.fill();

    if (isBlood) {
      // 血月猩红祭坛火盆
      const flick = Math.sin(elapsed * 9 + seed) * 3;
      const fireGlow = ctx.createRadialGradient(0, 0, 8, 0, 0, 74 + flick);
      fireGlow.addColorStop(0, 'rgba(255, 86, 72, 0.28)');
      fireGlow.addColorStop(1, 'rgba(255, 40, 80, 0)');
      ctx.fillStyle = fireGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 74 + flick, 0, Math.PI * 2);
      ctx.fill();

      // 黑曜石盆体
      ctx.fillStyle = '#29182c';
      ctx.strokeStyle = '#9c4c68';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 跳动猩红火焰核心
      ctx.fillStyle = '#ff4d6d';
      ctx.beginPath();
      ctx.arc(0, -1, 11 + flick * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe599';
      ctx.beginPath();
      ctx.arc(0, -2, 5 + flick * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 失落圣堂八角白金断柱
      ctx.fillStyle = '#252d4f';
      ctx.strokeStyle = 'rgba(246, 213, 122, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * 26;
        const py = Math.sin(a) * 26;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 柱顶浅色切面 + 发光圣印
      ctx.fillStyle = '#333f6b';
      ctx.beginPath();
      ctx.arc(-2, -2, 16, 0, Math.PI * 2);
      ctx.fill();

      const glow = 0.5 + Math.sin(elapsed * 2.4 + seed) * 0.25;
      ctx.strokeStyle = `rgba(124, 232, 255, ${glow})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-2, -2, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFloorLantern(ctx, x, y, isBlood, elapsed, seed) {
    ctx.save();
    ctx.translate(x, y);
    const pulse = 0.75 + Math.sin(elapsed * 3.2 + seed) * 0.25;
    const r = 48 * pulse;
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
    grad.addColorStop(0, isBlood ? 'rgba(255, 72, 110, 0.22)' : 'rgba(255, 226, 138, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isBlood ? '#ff6b8b' : '#fff0b3';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawGodRays(ctx, world, camX) {
    const key = world.stage.id;
    let cached = this.godRayCache.get(key);
    if (!cached) {
      const off = document.createElement('canvas');
      off.width = this.width;
      off.height = this.height;
      const octx = off.getContext('2d');
      const isBlood = key === 'blood_belfry';
      for (let i = 0; i < 3; i++) {
        const startX = i * (this.width * 0.36) - 60;
        const beamW = 135 + (i % 2) * 45;
        const grad = octx.createLinearGradient(startX, 0, startX + 220, this.height * 0.9);
        grad.addColorStop(0, isBlood ? 'rgba(255, 65, 110, 0.065)' : 'rgba(255, 238, 175, 0.065)');
        grad.addColorStop(0.55, isBlood ? 'rgba(180, 40, 95, 0.022)' : 'rgba(124, 232, 255, 0.022)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        octx.fillStyle = grad;
        octx.beginPath();
        octx.moveTo(startX, 0);
        octx.lineTo(startX + beamW, 0);
        octx.lineTo(startX + beamW + 260, this.height);
        octx.lineTo(startX + 260, this.height);
        octx.closePath();
        octx.fill();
      }
      cached = off;
      this.godRayCache.set(key, cached);
    }
    ctx.drawImage(cached, 0, 0);
  }

  _drawAuras(ctx, world) {
    const p = world.player;
    for (const slot of world.weapons.slots) {
      const def = WEAPONS[slot.id];
      if (def.type !== 'aura') continue;
      const st = world.weapons.getWeaponStats(slot);
      const r = st.radius * p.stats.area;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(world.elapsed * (def.isEvolved ? 0.85 : 0.42));

      const grad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
      grad.addColorStop(0, 'rgba(255, 240, 175, 0.03)');
      grad.addColorStop(0.78, def.isEvolved ? 'rgba(255, 224, 125, 0.16)' : 'rgba(136, 255, 209, 0.12)');
      grad.addColorStop(1, def.isEvolved ? 'rgba(255, 224, 125, 0.42)' : 'rgba(136, 255, 209, 0.32)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // 外环与内环双层法阵
      ctx.strokeStyle = def.color;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = def.isEvolved ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 内部六芒星圣殿符文
      ctx.globalAlpha = def.isEvolved ? 0.45 : 0.28;
      ctx.lineWidth = 1.4;
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3 + (tri * Math.PI) / 3;
          const x = Math.cos(a) * r * 0.8;
          const y = Math.sin(a) * r * 0.8;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawHazards(ctx, world) {
    for (const h of world.hazards) {
      const pct = Math.min(1, h.elapsed / h.delay);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.fillStyle = 'rgba(255, 45, 95, 0.16)';
      ctx.strokeStyle = 'rgba(255, 86, 126, 0.92)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 68, 108, 0.36)';
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * pct, 0, Math.PI * 2);
      ctx.fill();

      // 中心十字准星
      ctx.strokeStyle = 'rgba(255, 220, 230, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawChargeLines(ctx, world) {
    for (const e of world.enemies) {
      if (e.aiState !== 'windup') continue;
      ctx.save();
      ctx.strokeStyle = e.isBoss ? 'rgba(255, 38, 88, 0.9)' : 'rgba(255, 110, 145, 0.82)';
      ctx.lineWidth = e.isBoss ? 22 : 10;
      ctx.lineCap = 'round';
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.chargeTargetX, e.chargeTargetY);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawEnemyProjectiles(ctx, world) {
    const orbImg = this._getImage('./assets/projectiles/enemy_orb.png');
    ctx.save();
    for (let i = 0; i < world.enemyProjectiles.length; i++) {
      const b = world.enemyProjectiles[i];
      if (orbImg) {
        const sz = b.radius * 2.3;
        ctx.drawImage(orbImg, b.x - sz / 2, b.y - sz / 2, sz, sz);
        continue;
      }
      ctx.fillStyle = 'rgba(255, 47, 94, 0.38)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = b.color || '#ff2f5e';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5f8';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCandles(ctx, world) {
    const candleImg = this._getImage('./assets/pickups/holy_candle.png');
    for (const c of world.candles) {
      ctx.save();
      ctx.translate(c.x, c.y);
      const flick = Math.sin(world.elapsed * 8 + c.x) * 2.5;
      ctx.fillStyle = 'rgba(255, 215, 110, 0.2)';
      ctx.beginPath();
      ctx.arc(0, -4, 28 + flick, 0, Math.PI * 2);
      ctx.fill();

      if (candleImg) {
        ctx.drawImage(candleImg, -22, -26, 44, 44);
      } else {
        ctx.fillStyle = '#c89e4b';
        ctx.fillRect(-10, 8, 20, 4);
        ctx.fillStyle = '#e8c97e';
        ctx.fillRect(-4, -8, 8, 17);
        ctx.fillStyle = '#ffae42';
        ctx.beginPath();
        ctx.ellipse(0, -13, 5, 8 + flick * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawGems(ctx, world) {
    const vb = this.viewBounds;
    const gemUrls = [
      './assets/pickups/exp_crystal_blue.png',
      './assets/pickups/exp_crystal_purple.png',
      './assets/pickups/exp_crystal_gold.png',
    ];
    const colors = ['#7ce8ff', '#b294ff', '#ffe07a'];
    for (let i = 0; i < world.gems.length; i++) {
      const g = world.gems[i];
      if (g.x < vb.left || g.x > vb.right || g.y < vb.top || g.y > vb.bottom) continue;
      const img = this._getImage(gemUrls[g.tier] || gemUrls[0]);
      if (img) {
        const sz = g.tier === 2 ? 22 : g.tier === 1 ? 19 : 16;
        ctx.drawImage(img, g.x - sz / 2, g.y - sz / 2, sz, sz);
        continue;
      }
      const sz = g.tier === 2 ? 8.5 : g.tier === 1 ? 7 : 5.5;
      ctx.fillStyle = colors[g.tier] || colors[0];
      ctx.beginPath();
      ctx.moveTo(g.x, g.y - sz);
      ctx.lineTo(g.x + sz * 0.72, g.y);
      ctx.lineTo(g.x, g.y + sz);
      ctx.lineTo(g.x - sz * 0.72, g.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawPickups(ctx, world) {
    const chestImg = this._getImage('./assets/pickups/radiant_chest.png');
    const featherImg = this._getImage('./assets/pickups/holy_feather.png');
    for (const p of world.pickups) {
      ctx.save();
      ctx.translate(p.x, p.y + Math.sin(p.pulse) * 4);
      if (p.kind === 'chest') {
        const beam = ctx.createLinearGradient(0, -140, 0, 16);
        beam.addColorStop(0, 'rgba(255, 232, 138, 0)');
        beam.addColorStop(1, 'rgba(255, 232, 138, 0.45)');
        ctx.fillStyle = beam;
        ctx.fillRect(-18, -140, 36, 156);

        if (chestImg) {
          ctx.drawImage(chestImg, -22, -22, 44, 44);
        } else {
          ctx.fillStyle = '#e5a93c';
          ctx.strokeStyle = '#fff8dc';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.roundRect(-15, -11, 30, 22, 5);
          ctx.fill();
          ctx.stroke();
        }
      } else if (p.kind === 'feather' && featherImg) {
        ctx.fillStyle = 'rgba(255, 240, 180, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(featherImg, -14, -14, 28, 28);
      } else {
        ctx.fillStyle = 'rgba(255, 240, 180, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const icon = p.kind === 'heal' ? '💖' : p.kind === 'magnet' ? '🧲' : '🪶';
        ctx.fillText(icon, 0, 0);
      }
      ctx.restore();
    }
  }

  _drawEnemies(ctx, world) {
    const vb = this.viewBounds;
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      // Boss 提升至独立顶层渲染，避免被满屏超武弹幕遮挡
      if (e.isBoss) continue;
      if (e.x < vb.left || e.x > vb.right || e.y < vb.top || e.y > vb.bottom) continue;
      ctx.save();
      ctx.translate(e.x, e.y);

      // 落地阴影
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, e.radius * 0.88, e.radius * 0.9, e.radius * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      // 精英 / Boss 脚下暗黑旋转邪阵
      if (e.isElite || e.isBoss) {
        ctx.save();
        ctx.rotate(world.elapsed * (e.isBoss ? 1.2 : 0.7));
        ctx.strokeStyle = e.isBoss ? 'rgba(255, 42, 92, 0.85)' : 'rgba(255, 140, 102, 0.75)';
        ctx.lineWidth = e.isBoss ? 3 : 2;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const spriteImg = this._getImage(`./assets/enemies/${e.typeId}.png?v=3`);
      if (spriteImg) {
        const facingLeft = world.player.x < e.x;
        const bob = Math.sin(world.elapsed * 9 + e.uid) * (e.isBoss ? 3 : 1.8);
        const pulse = e.shape === 'bomber' && e.aiState === 'priming'
          ? 1 + Math.sin(world.elapsed * 28) * 0.16
          : 1;
        const drawSize = e.radius * (e.isBoss ? 3.2 : e.isElite ? 3.0 : 2.85) * pulse;
        ctx.save();
        ctx.translate(0, bob);
        if (facingLeft) ctx.scale(-1, 1);
        this._drawSpriteFrame(ctx, spriteImg, drawSize, world.elapsed + e.uid * 0.17, e.isBoss ? 7 : 8);
        if (e.flashTimer > 0) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.arc(0, 0, e.radius * 0.95, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Boss 转场无敌护盾结界
        if (e.phaseInvulnTimer > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 58, 108, 0.95)';
          ctx.fillStyle = 'rgba(255, 36, 84, 0.22)';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius * 1.45 + Math.sin(world.elapsed * 22) * 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        if (e.isElite && !e.isBoss) {
          const w = 48;
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(-w / 2, -e.radius - 18, w, 5);
          ctx.fillStyle = '#ff6b8b';
          ctx.fillRect(-w / 2, -e.radius - 18, w * Math.max(0, e.hp / e.maxHp), 5);
        }
        ctx.restore();
        continue;
      }

      const bodyColor = e.flashTimer > 0 ? '#ffffff' : e.color;
      ctx.fillStyle = bodyColor;

      if (e.shape === 'bat') {
        const flap = Math.sin(world.elapsed * 15 + e.uid) * 7;
        ctx.beginPath();
        ctx.moveTo(0, -e.radius * 0.55);
        ctx.lineTo(e.radius * 1.45, -6 + flap);
        ctx.lineTo(e.radius * 0.9, e.radius * 0.45 + flap * 0.3);
        ctx.lineTo(e.radius * 0.4, e.radius * 0.15);
        ctx.lineTo(0, e.radius * 0.55);
        ctx.lineTo(-e.radius * 0.4, e.radius * 0.15);
        ctx.lineTo(-e.radius * 0.9, e.radius * 0.45 + flap * 0.3);
        ctx.lineTo(-e.radius * 1.45, -6 + flap);
        ctx.closePath();
        ctx.fill();
      } else if (e.shape === 'imp') {
        // 尖角小恶魔
        ctx.beginPath();
        ctx.moveTo(-e.radius * 0.7, -e.radius * 0.5);
        ctx.lineTo(-e.radius * 1.05, -e.radius * 1.35);
        ctx.lineTo(-e.radius * 0.2, -e.radius * 0.85);
        ctx.moveTo(e.radius * 0.7, -e.radius * 0.5);
        ctx.lineTo(e.radius * 1.05, -e.radius * 1.35);
        ctx.lineTo(e.radius * 0.2, -e.radius * 0.85);
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'hound') {
        // 冲锋猎手：锐利双耳 + 蓄力红焰
        if (e.aiState === 'windup' || e.aiState === 'charging') {
          ctx.fillStyle = 'rgba(255, 65, 110, 0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = bodyColor;
        }
        ctx.beginPath();
        ctx.moveTo(-e.radius, -e.radius * 0.4);
        ctx.lineTo(-e.radius * 0.7, -e.radius * 1.4);
        ctx.lineTo(-e.radius * 0.1, -e.radius * 0.8);
        ctx.lineTo(e.radius * 0.1, -e.radius * 0.8);
        ctx.lineTo(e.radius * 0.7, -e.radius * 1.4);
        ctx.lineTo(e.radius, -e.radius * 0.4);
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'cultist') {
        // 猩红咏唱者：兜帽长袍 + 悬浮法球
        ctx.beginPath();
        ctx.moveTo(0, -e.radius * 1.35);
        ctx.lineTo(e.radius * 1.05, e.radius * 0.95);
        ctx.lineTo(-e.radius * 1.05, e.radius * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ff87aa';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // 漂浮法球
        ctx.fillStyle = '#ff4d79';
        ctx.beginPath();
        ctx.arc(e.radius * 1.05, -4 + Math.sin(world.elapsed * 6 + e.uid) * 3, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'bomber') {
        const pulse = e.aiState === 'priming' ? 1 + Math.sin(world.elapsed * 28) * 0.18 : 1;
        ctx.fillStyle = e.flashTimer > 0 ? '#ffffff' : '#3a1d24';
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = e.flashTimer > 0 ? '#ffffff' : '#ff6f3c';
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * 0.62 * pulse, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.shape === 'knight') {
        // 堕落重甲卫士：厚重盾牌轮廓 + 十字金属纹
        ctx.beginPath();
        ctx.roundRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2, 7);
        ctx.fill();
        ctx.strokeStyle = '#c5cce6';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 165, 95, 0.55)';
        ctx.beginPath();
        ctx.moveTo(0, -e.radius + 4);
        ctx.lineTo(0, e.radius - 4);
        ctx.moveTo(-e.radius + 4, 0);
        ctx.lineTo(e.radius - 4, 0);
        ctx.stroke();
      } else if (e.shape === 'boss' || e.shape === 'elite') {
        // 双层堕落魔翼 + 王冠
        const bFlap = Math.sin(world.elapsed * 6.5) * 9;
        ctx.beginPath();
        ctx.moveTo(-14, -6);
        ctx.lineTo(-e.radius * 2.0, -30 + bFlap);
        ctx.lineTo(-e.radius * 1.5, 22 + bFlap * 0.5);
        ctx.lineTo(-10, 14);
        ctx.moveTo(14, -6);
        ctx.lineTo(e.radius * 2.0, -30 + bFlap);
        ctx.lineTo(e.radius * 1.5, 22 + bFlap * 0.5);
        ctx.lineTo(10, 14);
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();

        // 暗金魔冠
        if (e.flashTimer <= 0) {
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.moveTo(-e.radius * 0.55, -e.radius * 0.85);
          ctx.lineTo(-e.radius * 0.35, -e.radius * 1.32);
          ctx.lineTo(0, -e.radius * 0.96);
          ctx.lineTo(e.radius * 0.35, -e.radius * 1.32);
          ctx.lineTo(e.radius * 0.55, -e.radius * 0.85);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 魔物发光双眼
      if (e.flashTimer <= 0) {
        ctx.fillStyle = e.eyeColor;
        const eyeY = e.shape === 'cultist' ? -e.radius * 0.25 : -e.radius * 0.14;
        ctx.beginPath();
        ctx.arc(-e.radius * 0.3, eyeY, Math.max(2.2, e.radius * 0.15), 0, Math.PI * 2);
        ctx.arc(e.radius * 0.3, eyeY, Math.max(2.2, e.radius * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }

      if (e.isElite && !e.isBoss) {
        const w = 48;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(-w / 2, -e.radius - 16, w, 5);
        ctx.fillStyle = '#ff6b8b';
        ctx.fillRect(-w / 2, -e.radius - 16, w * Math.max(0, e.hp / e.maxHp), 5);
      }

      ctx.restore();
    }
  }

  _drawPlayerTrail(ctx) {
    if (this.playerTrail.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const t of this.playerTrail) {
      const alpha = Math.max(0, t.life / t.maxLife) * 0.55;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4 * (t.life / t.maxLife) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPlayer(ctx, world) {
    const p = world.player;
    const ch = p.character;
    const flap = Math.sin(p.animTime * (p.ultActiveTimer > 0 ? 18 : 8.5)) * 7;
    const wingScale = p.ultActiveTimer > 0 ? 1.48 : 1.05;
    const spriteImg = this._getImage(ch.spriteUrl);
    const portraitImg = this._getImage(ch.portraitUrl);

    ctx.save();
    ctx.translate(p.x, p.y);

    // 脚下旋转圣光底座魔法阵
    ctx.save();
    ctx.rotate(p.animTime * 0.8);
    ctx.strokeStyle = ch.themeColor || '#f6d57a';
    ctx.globalAlpha = p.ultActiveTimer > 0 ? 0.65 : 0.32;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 柔和圣光辉光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const auraR = p.ultActiveTimer > 0 ? 74 : 42;
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, auraR);
    glow.addColorStop(0, p.ultActiveTimer > 0 ? 'rgba(255, 244, 185, 0.6)' : 'rgba(246, 213, 122, 0.26)');
    glow.addColorStop(1, 'rgba(124, 232, 255, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 圣光壁垒护盾结界
    if (p.shieldActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(124, 232, 255, 0.9)';
      ctx.fillStyle = 'rgba(124, 232, 255, 0.14)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 17 + Math.sin(p.animTime * 5) * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 脚下阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, 21, 17, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const r = p.radius + 3;
    const isMoving = Math.hypot(p.vx, p.vy) > 15;
    const bounce = isMoving ? Math.abs(Math.sin(p.animTime * 14)) * -4.5 : Math.sin(p.animTime * 3.5) * 1.5;
    const tilt = isMoving ? Math.sin(p.animTime * 14) * 0.06 : 0;
    const facingLeft = p.facingX < -0.1;

    if (spriteImg) {
      // Q 版战斗小人：自动支持单帧或横向多帧序列帧动画
      const drawSize = 68 * (p.ultActiveTimer > 0 ? 1.12 : 1.0);

      ctx.save();
      ctx.translate(0, bounce - 5);
      ctx.rotate(tilt);
      if (facingLeft) ctx.scale(-1, 1);
      this._drawSpriteFrame(ctx, spriteImg, drawSize, p.animTime, isMoving ? 10 : 5);
      if (p.hurtFlashTimer > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 70, 100, 0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // 尚未补齐 *_sprite.png 的角色：统一加入与 Q 版小人一致的弹跳与倾斜动效
      ctx.save();
      ctx.translate(0, bounce - 3);
      ctx.rotate(tilt);
      ctx.save();
      ctx.scale(wingScale, wingScale);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.fillStyle = ch.wingColor || '#fff2bf';
        ctx.globalAlpha = 0.94;
        ctx.beginPath();
        ctx.moveTo(8, -2);
        ctx.quadraticCurveTo(32, -24 + flap, 42, -2 + flap * 0.6);
        ctx.quadraticCurveTo(26, 8 + flap * 0.3, 8, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = ch.themeColor || '#f6d57a';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(8, 3);
        ctx.quadraticCurveTo(28, 2 + flap * 0.5, 34, 17 + flap * 0.4);
        ctx.quadraticCurveTo(18, 18, 7, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      if (portraitImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.clip();
        if (facingLeft) ctx.scale(-1, 1);
        const s = r * 2.5;
        ctx.drawImage(portraitImg, -s / 2, -s * 0.34, s, s * (portraitImg.height / portraitImg.width));
        if (p.hurtFlashTimer > 0) {
          ctx.fillStyle = 'rgba(255, 75, 110, 0.55)';
          ctx.fillRect(-r, -r, r * 2, r * 2);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = p.hurtFlashTimer > 0 ? '#ff6b8b' : '#f9fbff';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = p.ultActiveTimer > 0 ? '#fff6c7' : ch.themeColor;
      ctx.lineWidth = p.ultActiveTimer > 0 ? 3.2 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 脚下精简血条
    const hpPct = Math.max(0, p.hp / p.stats.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(-20, r + 10, 40, 4.5);
    ctx.fillStyle = hpPct > 0.35 ? '#5ef2a8' : '#ff5b77';
    ctx.fillRect(-20, r + 10, 40 * hpPct, 4.5);

    ctx.restore();
  }

  _drawOrbits(ctx, world) {
    const p = world.player;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const slot of world.weapons.slots) {
      const def = WEAPONS[slot.id];
      if (def.type !== 'orbit') continue;
      const st = world.weapons.getWeaponStats(slot);
      const radius = st.radius * p.stats.area;
      const orbSize = st.orbSize * p.stats.area;

      // 淡金色星轨路径环
      ctx.strokeStyle = def.color;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      for (let i = 0; i < st.count; i++) {
        const a = slot.orbitAngle + (i * Math.PI * 2) / st.count;
        const ox = p.x + Math.cos(a) * radius;
        const oy = p.y + Math.sin(a) * radius;
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.arc(ox, oy, orbSize, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ox, oy, orbSize * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawBossOverlay(ctx, world) {
    const e = world.activeBoss;
    if (!e || e.dead) return;
    const vb = this.viewBounds;
    if (e.x < vb.left - 180 || e.x > vb.right + 180 || e.y < vb.top - 180 || e.y > vb.bottom + 180) return;

    ctx.save();
    ctx.translate(e.x, e.y);

    // 巨型落地阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.ellipse(0, e.radius * 1.45, e.radius * 1.65, e.radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // 魔神猩红背光气场（满屏弹幕中依然极高能见度）
    const enraged = e.bossPhase === 2;
    const auraR = e.radius * (enraged ? 2.55 : 2.2);
    ctx.fillStyle = enraged ? 'rgba(255, 28, 78, 0.22)' : 'rgba(220, 32, 74, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // 巨型双层旋转暗红邪阵
    ctx.save();
    ctx.rotate(world.elapsed * (enraged ? 1.5 : 0.9));
    ctx.strokeStyle = enraged ? 'rgba(255, 64, 110, 0.92)' : 'rgba(255, 42, 92, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, e.radius * 1.58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 巨型萨麦尔 4 帧精灵（~270px 魔神压迫感！）
    const spriteImg = this._getImage(`./assets/enemies/${e.typeId}.png?v=3`);
    const facingLeft = world.player.x < e.x;
    const bob = Math.sin(world.elapsed * 6.5) * 4.5;
    const drawSize = e.radius * 4.5; // 60 * 4.5 = 270px

    ctx.save();
    ctx.translate(0, bob - 14);
    if (facingLeft) ctx.scale(-1, 1);
    if (spriteImg) {
      this._drawSpriteFrame(ctx, spriteImg, drawSize, world.elapsed, enraged ? 9 : 7);
    } else {
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    if (e.flashTimer > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 转场 1.5s 无敌护盾结界
    if (e.phaseInvulnTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 80, 125, 0.98)';
      ctx.fillStyle = 'rgba(255, 36, 84, 0.24)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 2.1 + Math.sin(world.elapsed * 24) * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawBossIndicator(ctx, world, camX, camY) {
    const boss = world.activeBoss;
    if (!boss || boss.dead) return;
    const sx = this.width / 2 + (boss.x - camX);
    const sy = this.height / 2 + (boss.y - camY);
    const pad = 44;
    // 若 Boss 已在屏幕内则不画边缘箭头
    if (sx > pad && sx < this.width - pad && sy > pad && sy < this.height - pad) return;

    const angle = Math.atan2(sy - this.height / 2, sx - this.width / 2);
    const ix = Math.max(pad, Math.min(this.width - pad, this.width / 2 + Math.cos(angle) * (this.width * 0.44)));
    const iy = Math.max(pad + 54, Math.min(this.height - pad - 40, this.height / 2 + Math.sin(angle) * (this.height * 0.42)));

    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(angle);
    ctx.fillStyle = '#ff2f5e';
    ctx.strokeStyle = '#fff0c2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawProjectiles(ctx, world) {
    const vb = this.viewBounds;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < world.projectiles.length; i++) {
      const p = world.projectiles[i];
      if (p.x < vb.left || p.x > vb.right || p.y < vb.top || p.y > vb.bottom) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      // 优先使用手绘弹幕贴图（方向 B：放入 assets/projectiles/<weaponId>.png 自动生效）
      const projImg = this._getImage(`./assets/projectiles/${p.weaponId}.png`);
      if (projImg) {
        const sz = p.radius * 3.0;
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(projImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
        continue;
      }

      if (p.kind === 'abyss_feather') {
        // 路西菲尔专属：暗紫 + 绯红双色流光堕落黑羽
        const tailLen = p.isEvolved ? p.radius * 4.2 : p.radius * 2.8;
        const tail = ctx.createLinearGradient(-tailLen, 0, p.radius * 1.5, 0);
        tail.addColorStop(0, 'rgba(130, 30, 180, 0)');
        tail.addColorStop(0.55, 'rgba(201, 91, 255, 0.75)');
        tail.addColorStop(1, '#ff3d8b');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.6, 0);
        ctx.lineTo(-tailLen, -p.radius * 0.32);
        ctx.lineTo(-tailLen * 0.75, 0);
        ctx.lineTo(-tailLen, p.radius * 0.32);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#2d0c45';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.6, 0);
        ctx.quadraticCurveTo(0, -p.radius * 0.62, -p.radius * 1.25, 0);
        ctx.quadraticCurveTo(0, p.radius * 0.62, p.radius * 1.6, 0);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ff99cc';
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.2, 0);
        ctx.quadraticCurveTo(0, -p.radius * 0.2, -p.radius * 0.7, 0);
        ctx.quadraticCurveTo(0, p.radius * 0.2, p.radius * 1.2, 0);
        ctx.fill();
      } else if (p.kind === 'feather') {
        // 圣光羽刃 + 流光长拖尾
        const tailLen = p.isEvolved ? p.radius * 3.8 : p.radius * 2.5;
        const tail = ctx.createLinearGradient(-tailLen, 0, p.radius * 1.4, 0);
        tail.addColorStop(0, 'rgba(255, 240, 175, 0)');
        tail.addColorStop(1, p.color);
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.4, 0);
        ctx.lineTo(-tailLen, -p.radius * 0.25);
        ctx.lineTo(-tailLen, p.radius * 0.25);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.5, 0);
        ctx.quadraticCurveTo(0, -p.radius * 0.58, -p.radius * 1.15, 0);
        ctx.quadraticCurveTo(0, p.radius * 0.58, p.radius * 1.5, 0);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(p.radius * 1.1, 0);
        ctx.quadraticCurveTo(0, -p.radius * 0.24, -p.radius * 0.6, 0);
        ctx.quadraticCurveTo(0, p.radius * 0.24, p.radius * 1.1, 0);
        ctx.fill();
      } else if (p.kind === 'boomerang') {
        ctx.fillStyle = p.color;
        const r = p.radius;
        ctx.fillRect(-r, -r * 0.22, r * 2, r * 0.44);
        ctx.fillRect(-r * 0.22, -r, r * 0.44, r * 2);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawEffects(ctx, world) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const fx of world.effects) {
      const t = fx.life / fx.maxLife;
      if (fx.kind === 'thunder') {
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = 4 + t * 6;
        ctx.beginPath();
        ctx.moveTo(fx.x + (Math.random() - 0.5) * 26, fx.y - 440);
        ctx.lineTo(fx.x - 14, fx.y - 240);
        ctx.lineTo(fx.x + 16, fx.y - 110);
        ctx.lineTo(fx.x, fx.y);
        ctx.stroke();

        // 闪电白芯
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = fx.color;
        ctx.globalAlpha = t * 0.38;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'shockwave') {
        const currR = fx.radius * (1 - t * 0.65);
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = 5 * t + 1.5;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, currR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawParticles(ctx, world) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of world.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDamageTexts(ctx, world) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const t of world.damageTexts) {
      ctx.globalAlpha = Math.min(1, t.life / t.maxLife + 0.2);
      ctx.font = t.isCrit ? '900 18px sans-serif' : '700 13px sans-serif';
      ctx.fillStyle = '#000000';
      ctx.fillText(t.text, t.x + 1.2, t.y + 1.2);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  _drawAmbientMotes(ctx, world, camX, camY) {
    const isBlood = world.stage.id === 'blood_belfry';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.ambientMotes) {
      const sx = (((m.x * this.width - camX * m.parallax) % this.width) + this.width) % this.width;
      const sy = (((m.y * this.height - world.elapsed * m.speedY * this.height - camY * m.parallax) % this.height) + this.height) % this.height;
      const alpha = 0.25 + Math.sin(world.elapsed * 2.5 + m.phase) * 0.2;
      ctx.globalAlpha = Math.max(0.05, alpha);
      ctx.fillStyle = isBlood ? '#ff7c9c' : '#ffe9a8';
      ctx.beginPath();
      ctx.arc(sx, sy, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawVignette(ctx, world) {
    const key = world.stage.id;
    let cached = this.vignetteCache.get(key);
    if (!cached) {
      const off = document.createElement('canvas');
      off.width = this.width;
      off.height = this.height;
      const octx = off.getContext('2d');
      const cx = this.width / 2;
      const cy = this.height / 2;
      const outerR = Math.hypot(cx, cy);
      const grad = octx.createRadialGradient(cx, cy, outerR * 0.46, cx, cy, outerR);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      const tint = key === 'blood_belfry' ? 'rgba(26, 4, 16, 0.54)' : 'rgba(5, 8, 22, 0.48)';
      grad.addColorStop(1, tint);
      octx.fillStyle = grad;
      octx.fillRect(0, 0, this.width, this.height);
      cached = off;
      this.vignetteCache.set(key, cached);
    }
    ctx.drawImage(cached, 0, 0);
  }

  _drawJoystick(ctx, joy) {
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 213, 122, 0.55)';
    ctx.fillStyle = 'rgba(15, 20, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joy.originX, joy.originY, joy.maxRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(246, 213, 122, 0.85)';
    ctx.beginPath();
    ctx.arc(joy.currX, joy.currY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
