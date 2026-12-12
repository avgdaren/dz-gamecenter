import { CHARACTERS, getCharacterById, buildCharacterSvg, MAX_CHAR_STAR, STAR_UPGRADE_COSTS } from '../data/characters.js';
import { STAGES, getStageById, getModeById } from '../data/enemies.js';
import { WEAPONS, BASE_WEAPON_IDS } from '../data/weapons.js';
import { PASSIVES } from '../data/passives.js';
import { TALENTS, getTalentCost } from '../data/talents.js';
import { STIGMATA, MAX_EQUIPPED_STIGMATA, getStigmaById } from '../data/stigmata.js';
import { generateReportPoster } from './ReportPoster.js';

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderIconHtml(item, className = 'ui-icon-img') {
  const fallback = escapeHtml(item?.icon || '✦');
  const url = item?.iconUrl ? String(item.iconUrl) : '';
  // 仅允许相对路径静态资源，禁止 javascript:/data: 等协议注入
  if (url && /^\.\/assets\/[a-zA-Z0-9_./-]+(\?v=[0-9]+)?$/.test(url)) {
    return `<img class="${escapeHtml(className)}" src="${escapeHtml(url)}" alt="${escapeHtml(item?.name || '')}" />`;
  }
  return fallback;
}

export class UIManager {
  constructor({ storage, discuz, callbacks }) {
    this.storage = storage;
    this.discuz = discuz;
    this.callbacks = callbacks;

    this.selectedCharId = 'seraphina';
    this.selectedStageId = 'cathedral_yard';
    this.selectedModeId = 'standard';
    this.lastReport = null;
    this.lastPosterUrl = '';
    this.bannerTimer = null;
    this.cutinTimer = null;
    this._lastSlotsKey = '';
    this._lastHudTick = 0;

    this._cacheElements();
    this._bindEvents();
    this.renderLobby();
    // 首次进入自动弹出极简新手指南
    if (!this.storage.data.hasSeenGuide) {
      this.openGuide();
    }
  }

  _cacheElements() {
    this.el = {
      lobbyScreen: document.getElementById('lobby-screen'),
      hudLayer: document.getElementById('hud-layer'),
      lobbyFeathers: document.getElementById('lobby-feathers'),
      lobbyUsername: document.getElementById('lobby-username'),
      heroPortrait: document.getElementById('hero-portrait-wrap'),
      heroRoleTag: document.getElementById('hero-role-tag'),
      heroName: document.getElementById('hero-name'),
      heroStars: document.getElementById('hero-stars'),
      heroDesc: document.getElementById('hero-desc'),
      heroWeapon: document.getElementById('hero-weapon'),
      heroUltimate: document.getElementById('hero-ultimate'),
      heroStats: document.getElementById('hero-stats'),
      heroStarPerk: document.getElementById('hero-star-perk'),
      btnStarUpgrade: document.getElementById('btn-star-upgrade'),
      lobbyStigmaCount: document.getElementById('lobby-stigma-count'),
      charGrid: document.getElementById('char-grid'),
      stageList: document.getElementById('stage-list'),
      btnStart: document.getElementById('btn-start-game'),

      // HUD
      expFill: document.getElementById('hud-exp-fill'),
      hudLevel: document.getElementById('hud-level'),
      hudStageName: document.getElementById('hud-stage-name'),
      hudWeapons: document.getElementById('hud-weapons'),
      hudPassives: document.getElementById('hud-passives'),
      hudTimer: document.getElementById('hud-timer'),
      hudWave: document.getElementById('hud-wave'),
      hudKills: document.getElementById('hud-kills'),
      hudGold: document.getElementById('hud-gold'),
      hudBossWrap: document.getElementById('hud-boss-wrap'),
      hudBossName: document.getElementById('hud-boss-name'),
      hudBossFill: document.getElementById('hud-boss-fill'),
      hudBanner: document.getElementById('hud-banner'),
      hudHpText: document.getElementById('hud-hp-text'),
      hudHpFill: document.getElementById('hud-hp-fill'),
      btnUltimate: document.getElementById('btn-ultimate'),
      hudUltFill: document.getElementById('hud-ult-fill'),
      hudUltText: document.getElementById('hud-ult-text'),
      btnAudioToggle: document.getElementById('btn-audio-toggle'),
      btnPause: document.getElementById('btn-pause'),

      // Cut-in
      cutinOverlay: document.getElementById('cutin-overlay'),
      cutinPortrait: document.getElementById('cutin-portrait'),
      cutinTitle: document.getElementById('cutin-title'),
      cutinQuote: document.getElementById('cutin-quote'),

      // Modals
      levelupModal: document.getElementById('levelup-modal'),
      upgradeCards: document.getElementById('upgrade-cards'),
      btnReroll: document.getElementById('btn-reroll-upgrades'),
      chestModal: document.getElementById('chest-modal'),
      chestTitle: document.getElementById('chest-title'),
      chestRewards: document.getElementById('chest-rewards'),
      btnChestConfirm: document.getElementById('btn-chest-confirm'),
      pauseModal: document.getElementById('pause-modal'),
      pauseStats: document.getElementById('pause-stats'),
      resultModal: document.getElementById('result-modal'),
      resultRank: document.getElementById('result-rank'),
      resultBadge: document.getElementById('result-badge'),
      resultTitle: document.getElementById('result-title'),
      resultSubtitle: document.getElementById('result-subtitle'),
      resultSummary: document.getElementById('result-summary'),
      resultDpsList: document.getElementById('result-dps-list'),
      talentModal: document.getElementById('talent-modal'),
      talentFeathers: document.getElementById('talent-feathers'),
      talentGrid: document.getElementById('talent-grid'),
      stigmaModal: document.getElementById('stigma-modal'),
      stigmaFeathers: document.getElementById('stigma-feathers'),
      stigmaEquippedBar: document.getElementById('stigma-equipped-bar'),
      stigmaGrid: document.getElementById('stigma-grid'),
      guideModal: document.getElementById('guide-modal'),
      codexModal: document.getElementById('codex-modal'),
      codexList: document.getElementById('codex-list'),
      rankModal: document.getElementById('rank-modal'),
      rankSourceTip: document.getElementById('rank-source-tip'),
      rankList: document.getElementById('rank-list'),
      posterModal: document.getElementById('poster-modal'),
      posterPreviewImg: document.getElementById('poster-preview-img'),
    };
  }

  _bindEvents() {
    this.el.btnStart.addEventListener('click', () => {
      const char = getCharacterById(this.selectedCharId);
      const unlocked = this.storage.data.unlockedChars.includes(char.id);
      if (!unlocked) {
        if (this.storage.unlockCharacter(char.id, char.unlockCost)) {
          this.renderLobby();
        } else {
          alert(`圣羽不足！解锁【${char.name}】需要 ${char.unlockCost} 圣羽。`);
        }
        return;
      }
      this.callbacks.onStartGame(this.selectedCharId, this.selectedStageId, this.selectedModeId);
    });

    document.querySelectorAll('#mode-switch .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedModeId = btn.dataset.mode;
        document.querySelectorAll('#mode-switch .mode-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.mode === this.selectedModeId);
        });
        this.renderLobby();
      });
    });

    document.getElementById('btn-open-guide').addEventListener('click', () => this.openGuide());
    document.getElementById('btn-guide-close').addEventListener('click', () => {
      this.el.guideModal.classList.add('hidden');
      this.storage.markGuideSeen();
    });

    document.getElementById('btn-open-stigmata').addEventListener('click', () => this.openStigmata());
    document.getElementById('btn-stigma-close').addEventListener('click', () => {
      this.el.stigmaModal.classList.add('hidden');
      this.renderLobby();
    });

    this.el.btnStarUpgrade.addEventListener('click', () => {
      const res = this.storage.upgradeCharStar(this.selectedCharId);
      if (res.ok) {
        this.renderLobby();
      } else if (res.reason === 'feathers') {
        alert(`圣羽不足！突破至下一星级需要 ${res.cost} 圣羽。`);
      }
    });

    document.getElementById('btn-open-talents').addEventListener('click', () => this.openTalents());
    document.getElementById('btn-talent-close').addEventListener('click', () => {
      this.el.talentModal.classList.add('hidden');
      this.renderLobby();
    });
    document.getElementById('btn-talent-reset').addEventListener('click', () => this._resetTalents());

    document.getElementById('btn-open-codex').addEventListener('click', () => this.openCodex());
    document.getElementById('btn-codex-close').addEventListener('click', () => {
      this.el.codexModal.classList.add('hidden');
    });

    document.getElementById('btn-open-rank').addEventListener('click', () => this.openRanks());
    document.getElementById('btn-rank-close').addEventListener('click', () => {
      this.el.rankModal.classList.add('hidden');
    });

    this.el.btnAudioToggle.addEventListener('click', () => {
      const muted = this.callbacks.onToggleAudio();
      this.el.btnAudioToggle.textContent = muted ? '🔇' : '🔊';
    });

    this.el.btnPause.addEventListener('click', () => this.callbacks.onTogglePause());
    this.el.btnUltimate.addEventListener('click', () => this.callbacks.onUltimate());

    document.getElementById('btn-resume').addEventListener('click', () => this.callbacks.onTogglePause());
    document.getElementById('btn-quit-run').addEventListener('click', () => {
      this.el.pauseModal.classList.add('hidden');
      this.callbacks.onQuitRun();
    });

    this.el.btnChestConfirm.addEventListener('click', () => {
      this.el.chestModal.classList.add('hidden');
      this.callbacks.onModalClosed();
    });

    document.getElementById('btn-result-retry').addEventListener('click', () => {
      this.el.resultModal.classList.add('hidden');
      this.callbacks.onStartGame(this.selectedCharId, this.selectedStageId, this.selectedModeId);
    });

    document.getElementById('btn-result-lobby').addEventListener('click', () => {
      this.el.resultModal.classList.add('hidden');
      this.showLobby();
    });

    document.getElementById('btn-download-poster').addEventListener('click', () => this._openPosterModal());
    document.getElementById('btn-poster-close').addEventListener('click', () => {
      this.el.posterModal.classList.add('hidden');
    });
    document.getElementById('btn-poster-save').addEventListener('click', () => {
      if (!this.lastPosterUrl) return;
      const a = document.createElement('a');
      a.href = this.lastPosterUrl;
      a.download = `angel-survivors-report-${Date.now()}.png`;
      a.click();
    });

    document.getElementById('btn-share-discuz').addEventListener('click', async () => {
      if (!this.lastReport) return;
      const res = await this.discuz.copyForumReportBBCode(this.lastReport);
      if (res.message) {
        alert(res.message);
      }
    });
  }

  renderLobby() {
    this.el.lobbyFeathers.textContent = this.storage.data.feathers;
    this.el.lobbyUsername.textContent = this.discuz.username;

    const char = getCharacterById(this.selectedCharId);
    const isUnlocked = this.storage.data.unlockedChars.includes(char.id);
    const star = this.storage.getCharStar(char.id);
    const extraStars = Math.max(0, star - 1);

    this.el.lobbyStigmaCount.textContent = `(${this.storage.data.equippedStigmata.length}/${MAX_EQUIPPED_STIGMATA})`;
    this.el.heroPortrait.innerHTML = char.portraitUrl
      ? `<img src="${escapeHtml(char.portraitUrl)}" alt="${escapeHtml(char.name)}" />`
      : buildCharacterSvg(char);
    this.el.heroRoleTag.textContent = char.title;
    this.el.heroName.textContent = char.name;
    this.el.heroStars.textContent = '★'.repeat(star) + '☆'.repeat(MAX_CHAR_STAR - star);
    this.el.heroDesc.textContent = char.desc;
    this.el.heroWeapon.textContent = WEAPONS[char.startWeapon]?.name || char.startWeapon;
    this.el.heroUltimate.textContent = char.ultimate.name;

    const dispHp = Math.round(char.stats.maxHp * (1 + extraStars * 0.08));
    const dispMight = Math.round((char.stats.might + extraStars * 0.06) * 100);
    this.el.heroStats.innerHTML = `
      <div class="stat-mini"><span>生命</span><strong>${dispHp}</strong></div>
      <div class="stat-mini"><span>移速</span><strong>${char.stats.moveSpeed}</strong></div>
      <div class="stat-mini"><span>攻击倍率</span><strong>${dispMight}%</strong></div>
    `;

    // 圣翼突破提示与按钮
    if (!isUnlocked) {
      this.el.heroStarPerk.textContent = char.starPerks?.[3] || '解锁角色后可进行 1★~5★ 圣翼突破';
      this.el.btnStarUpgrade.textContent = '未解锁';
      this.el.btnStarUpgrade.disabled = true;
    } else if (star >= MAX_CHAR_STAR) {
      this.el.heroStarPerk.textContent = `✦ 已达满星巅峰！${char.starPerks?.[5] || ''}`;
      this.el.btnStarUpgrade.textContent = '已满星 ★5';
      this.el.btnStarUpgrade.disabled = true;
    } else {
      const cost = STAR_UPGRADE_COSTS[star];
      const nextMilestone = star < 3 ? char.starPerks?.[3] : char.starPerks?.[5];
      this.el.heroStarPerk.textContent = `每星 +8% 生命/+6% 攻击 · ${nextMilestone || ''}`;
      this.el.btnStarUpgrade.textContent = `✦ 突破至 ${star + 1}★ (🪶${cost})`;
      this.el.btnStarUpgrade.disabled = this.storage.data.feathers < cost;
    }

    this.el.btnStart.innerHTML = isUnlocked
      ? `<span class="btn-glow"></span><span>✦ 展开圣翼 · 开始战斗</span>`
      : `<span class="btn-glow"></span><span>🔓 消耗 ${char.unlockCost} 圣羽解锁 ${char.name}</span>`;

    // 角色网格
    this.el.charGrid.innerHTML = CHARACTERS.map((c) => {
      const owned = this.storage.data.unlockedChars.includes(c.id);
      const avatarContent = c.portraitUrl
        ? `<img src="${c.portraitUrl}" alt="${c.name}" />`
        : c.icon;
      return `
        <div class="char-card ${c.id === this.selectedCharId ? 'selected' : ''} ${owned ? '' : 'locked'}" data-char="${c.id}">
          <div class="char-card-avatar" style="background: radial-gradient(circle, ${c.themeColor}44, transparent); border-color:${c.themeColor}">
            ${avatarContent}
          </div>
          <div class="char-card-name">${c.name}</div>
          <div class="char-card-sub">${c.title}</div>
          ${owned ? '' : `<span class="char-lock-tag">🪶 ${c.unlockCost}</span>`}
        </div>
      `;
    }).join('');

    this.el.charGrid.querySelectorAll('.char-card').forEach((node) => {
      node.addEventListener('click', () => {
        this.selectedCharId = node.dataset.char;
        this.renderLobby();
      });
    });

    // 地图选择
    const mode = getModeById(this.selectedModeId);
    this.el.stageList.innerHTML = STAGES.map((st) => `
      <div class="stage-card ${st.id === this.selectedStageId ? 'selected' : ''}" data-stage="${st.id}">
        <h4>${st.name}</h4>
        <p>${st.desc}</p>
        <div class="stage-meta">${mode.name} · 难度 ×${st.difficulty.toFixed(1)} · 圣羽 ×${(st.featherBonus * mode.featherBonus).toFixed(2)}</div>
      </div>
    `).join('');

    this.el.stageList.querySelectorAll('.stage-card').forEach((node) => {
      node.addEventListener('click', () => {
        this.selectedStageId = node.dataset.stage;
        this.renderLobby();
      });
    });
  }

  showLobby() {
    this.el.hudLayer.classList.add('hidden');
    this.el.lobbyScreen.classList.remove('hidden');
    this.renderLobby();
  }

  showBattleHUD(stage) {
    this._lastSlotsKey = '';
    this._lastHudTick = 0;
    this.el.lobbyScreen.classList.add('hidden');
    this.el.hudLayer.classList.remove('hidden');
    this.el.hudStageName.textContent = stage.name;
    this.el.hudBossWrap.classList.add('hidden');
  }

  updateHUD(world, force = false) {
    const now = performance.now();
    if (!force && now - this._lastHudTick < 95) return;
    this._lastHudTick = now;

    const p = world.player;
    const expPct = Math.min(100, (p.exp / p.nextExp) * 100);
    this.el.expFill.style.width = `${expPct}%`;
    this.el.hudLevel.textContent = `LV. ${p.level}`;
    const remaining = Math.max(0, world.durationSec - world.elapsed);
    this.el.hudTimer.textContent = world.bossSpawned ? 'BOSS 降临' : formatTime(remaining);
    this.el.hudWave.textContent = world.bossSpawned ? '击败深渊领主以净化战场' : world.currentWaveLabel;
    this.el.hudKills.textContent = world.kills;
    this.el.hudGold.textContent = world.runFeathers;

    const hpPct = Math.max(0, (p.hp / p.stats.maxHp) * 100);
    this.el.hudHpText.textContent = `${Math.ceil(p.hp)} / ${p.stats.maxHp}`;
    this.el.hudHpFill.style.width = `${hpPct}%`;

    // 觉醒能量
    const ultPct = p.ultActiveTimer > 0
      ? (p.ultActiveTimer / p.character.ultimate.duration) * 100
      : p.ultEnergy;
    this.el.hudUltFill.style.height = `${Math.min(100, ultPct)}%`;
    this.el.hudUltText.textContent = p.ultActiveTimer > 0
      ? `${p.ultActiveTimer.toFixed(1)}s`
      : `${Math.floor(p.ultEnergy)}%`;
    const ready = p.canActivateUlt();
    this.el.btnUltimate.disabled = !ready;
    this.el.btnUltimate.classList.toggle('ready', ready);

    // Boss 血条
    if (world.activeBoss && !world.activeBoss.dead) {
      this.el.hudBossWrap.classList.remove('hidden');
      const phaseTag = world.activeBoss.bossPhase === 2 ? ' 【狂暴二阶段】' : '';
      this.el.hudBossName.textContent = `${world.activeBoss.name}${phaseTag}`;
      this.el.hudBossFill.style.width = `${Math.max(0, (world.activeBoss.hp / world.activeBoss.maxHp) * 100)}%`;
    } else {
      this.el.hudBossWrap.classList.add('hidden');
    }

    // 武器与圣物槽（仅在构筑或等级变化时更新 DOM，彻底避免每帧重建 img 卡顿）
    const passiveEntries = Array.from(p.passives.entries());
    const slotsKey =
      world.weapons.slots.map((s) => `${s.id}:${s.level}`).join('|') +
      '##' +
      passiveEntries.map(([id, lv]) => `${id}:${lv}`).join('|');

    if (slotsKey !== this._lastSlotsKey) {
      this._lastSlotsKey = slotsKey;
      this.el.hudWeapons.innerHTML = Array.from({ length: 6 }, (_, i) => {
        const slot = world.weapons.slots[i];
        if (!slot) return `<div class="item-slot"></div>`;
        const def = WEAPONS[slot.id];
        return `
          <div class="item-slot ${def.isEvolved ? 'evolved' : ''}" title="${def.name}">
            ${renderIconHtml(def, 'slot-icon-img')}
            <span class="slot-lv">${def.isEvolved ? '★' : slot.level}</span>
          </div>
        `;
      }).join('');

      this.el.hudPassives.innerHTML = Array.from({ length: 6 }, (_, i) => {
        const pair = passiveEntries[i];
        if (!pair) return `<div class="item-slot"></div>`;
        const [pid, lv] = pair;
        const def = PASSIVES[pid];
        return `
          <div class="item-slot" title="${def.name}">
            ${renderIconHtml(def, 'slot-icon-img')}
            <span class="slot-lv">${lv}</span>
          </div>
        `;
      }).join('');
    }
  }

  showBanner(text) {
    this.el.hudBanner.textContent = text;
    this.el.hudBanner.classList.remove('hidden');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => {
      this.el.hudBanner.classList.add('hidden');
    }, 3000);
  }

  openGuide() {
    this.el.guideModal.classList.remove('hidden');
  }

  showUltimateCutin(character) {
    this.el.cutinPortrait.innerHTML = character.portraitUrl
      ? `<img src="${escapeHtml(character.portraitUrl)}" alt="${escapeHtml(character.name)}" />`
      : buildCharacterSvg(character);
    this.el.cutinTitle.textContent = character.ultimate.name;
    this.el.cutinQuote.textContent = character.ultimate.quote;
    // 强制重播 CSS 虚影与大字冲击动画
    this.el.cutinOverlay.classList.add('hidden');
    void this.el.cutinOverlay.offsetWidth;
    this.el.cutinOverlay.classList.remove('hidden');
    clearTimeout(this.cutinTimer);
    this.cutinTimer = setTimeout(() => {
      this.el.cutinOverlay.classList.add('hidden');
    }, 1520);
  }

  showLevelUpModal(choices, rerollsLeft, onPick, onReroll) {
    this.el.upgradeCards.innerHTML = choices.map((c, idx) => `
      <div class="upgrade-card" data-idx="${idx}">
        <span class="card-type-tag">${c.tag}</span>
        <div class="card-icon">${renderIconHtml(c)}</div>
        <div class="card-title">${c.name}</div>
        <div class="card-level">${c.levelText}</div>
        <div class="card-desc">${c.desc}</div>
        <div class="card-synergy">${c.synergy || ''}</div>
      </div>
    `).join('');

    this.el.upgradeCards.querySelectorAll('.upgrade-card').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.idx);
        this.el.levelupModal.classList.add('hidden');
        onPick(choices[idx]);
      });
    });

    this.el.btnReroll.textContent = `🔄 刷新祝福（剩余 ${rerollsLeft} 次）`;
    this.el.btnReroll.disabled = rerollsLeft <= 0;
    this.el.btnReroll.onclick = () => {
      if (rerollsLeft > 0) onReroll?.();
    };

    this.el.levelupModal.classList.remove('hidden');
  }

  showChestModal(rewards) {
    const hasEvo = rewards.some((r) => r.isEvolution);
    this.el.chestTitle.textContent = hasEvo ? '✦ 超武进化降临！✦' : '开启了圣辉宝箱！';
    this.el.chestRewards.innerHTML = rewards.map((r) => `
      <div class="chest-item">
        <div class="chest-item-icon">${renderIconHtml(r)}</div>
        <div>
          <div class="card-title">${r.title}</div>
          <div class="card-desc">${r.desc}</div>
        </div>
      </div>
    `).join('');
    this.el.chestModal.classList.remove('hidden');
  }

  showPauseModal(world, visible) {
    if (!visible) {
      this.el.pauseModal.classList.add('hidden');
      return;
    }
    const p = world.player;
    this.el.pauseStats.innerHTML = `
      <div class="summary-box"><span>攻击倍率</span><strong>${Math.round(p.stats.might * 100)}%</strong></div>
      <div class="summary-box"><span>冷却缩减</span><strong>${Math.round((1 - p.stats.cooldown) * 100)}%</strong></div>
      <div class="summary-box"><span>移动速度</span><strong>${Math.round(p.stats.moveSpeed)}</strong></div>
      <div class="summary-box"><span>暴击概率</span><strong>${Math.round(p.stats.critChance * 100)}%</strong></div>
    `;
    this.el.pauseModal.classList.remove('hidden');
  }

  showResultModal(report) {
    const rank = report.victory ? 'S' : report.elapsed >= 480 ? 'A' : report.elapsed >= 210 ? 'B' : 'C';
    report.rank = rank;
    this.lastReport = report;
    this.lastPosterUrl = '';

    this.el.resultRank.textContent = rank;
    this.el.resultBadge.textContent = report.victory ? '✦ 圣域凯旋 ✦' : '战局结算';
    this.el.resultTitle.textContent = report.victory ? '成功净化深渊领主！' : '羽翼暂歇 · 圣光不灭';
    this.el.resultSubtitle.textContent = `${report.character.title}·${report.character.name}  |  ${report.stage.name}`;

    this.el.resultSummary.innerHTML = `
      <div class="summary-box"><span>生存时长</span><strong>${formatTime(report.elapsed)}</strong></div>
      <div class="summary-box"><span>净化魔物</span><strong>${report.kills}</strong></div>
      <div class="summary-box"><span>最终等级</span><strong>LV.${report.level}</strong></div>
      <div class="summary-box"><span>获得圣羽</span><strong>+${report.feathersEarned}</strong></div>
    `;

    const sorted = [...report.weapons].sort((a, b) => b.damage - a.damage);
    const maxDmg = Math.max(1, sorted[0]?.damage || 1);
    this.el.resultDpsList.innerHTML = sorted.map((w) => {
      const def = WEAPONS[w.id] || { name: w.id, icon: '✦', isEvolved: false };
      const pct = Math.max(4, Math.round((w.damage / maxDmg) * 100));
      return `
        <div class="dps-row">
          <div>${renderIconHtml(def, 'ui-icon-sm')} ${def.name}${def.isEvolved ? ' ★' : ''}</div>
          <div class="dps-bar-track"><div class="dps-bar-fill" style="width:${pct}%"></div></div>
          <div class="dps-num">${w.damage.toLocaleString()}</div>
        </div>
      `;
    }).join('');

    this.el.resultModal.classList.remove('hidden');
  }

  async _openPosterModal() {
    if (!this.lastReport) return;
    this.lastPosterUrl = await generateReportPoster(this.lastReport, this.discuz.username);
    this.el.posterPreviewImg.src = this.lastPosterUrl;
    this.el.posterModal.classList.remove('hidden');
  }

  openStigmata() {
    this._renderStigmata();
    this.el.stigmaModal.classList.remove('hidden');
  }

  _renderStigmata() {
    this.el.stigmaFeathers.textContent = this.storage.data.feathers;
    const equipped = this.storage.data.equippedStigmata;

    this.el.stigmaEquippedBar.innerHTML = Array.from({ length: MAX_EQUIPPED_STIGMATA }, (_, idx) => {
      const sid = equipped[idx];
      const st = sid ? getStigmaById(sid) : null;
      if (!st) {
        return `<div class="stigma-slot-pill empty">槽位 ${idx + 1} · 点击下方圣痕装配</div>`;
      }
      return `<div class="stigma-slot-pill">${renderIconHtml(st, 'ui-icon-sm')}<span>${st.name}</span></div>`;
    }).join('');

    this.el.stigmaGrid.innerHTML = STIGMATA.map((s) => {
      const unlocked = this.storage.data.unlockedStigmata.includes(s.id);
      const isEquipped = equipped.includes(s.id);
      const slotsFull = equipped.length >= MAX_EQUIPPED_STIGMATA;
      let btnText = '装配';
      let disabled = false;
      if (!unlocked) {
        btnText = `解锁 · 🪶 ${s.cost}`;
        disabled = this.storage.data.feathers < s.cost;
      } else if (isEquipped) {
        btnText = '✓ 已装配（点击卸下）';
      } else if (slotsFull) {
        btnText = '槽位已满 (3/3)';
        disabled = true;
      }

      return `
        <div class="stigma-card ${isEquipped ? 'equipped' : ''}">
          <div class="talent-head">
            <span class="talent-title">${renderIconHtml(s, 'ui-icon-sm')} ${s.name}</span>
            <span class="stigma-tag">${s.tag}</span>
          </div>
          <div class="talent-desc">${s.desc}</div>
          <button class="${isEquipped ? 'btn-ghost' : 'btn-secondary'}" data-stigma="${s.id}" ${disabled ? 'disabled' : ''}>
            ${btnText}
          </button>
        </div>
      `;
    }).join('');

    this.el.stigmaGrid.querySelectorAll('button[data-stigma]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = getStigmaById(btn.dataset.stigma);
        if (!st) return;
        const unlocked = this.storage.data.unlockedStigmata.includes(st.id);
        if (!unlocked) {
          if (this.storage.unlockStigma(st.id, st.cost)) {
            this._renderStigmata();
          }
        } else {
          this.storage.toggleEquipStigma(st.id);
          this._renderStigmata();
        }
      });
    });
  }

  openTalents() {
    this._renderTalents();
    this.el.talentModal.classList.remove('hidden');
  }

  _renderTalents() {
    this.el.talentFeathers.textContent = this.storage.data.feathers;
    this.el.talentGrid.innerHTML = TALENTS.map((t) => {
      const lv = this.storage.data.talents[t.id] || 0;
      const isMax = lv >= t.maxLevel;
      const cost = getTalentCost(t, lv);
      return `
        <div class="talent-card">
          <div class="talent-head">
            <span class="talent-title">${renderIconHtml(t, 'ui-icon-sm')} ${t.name}</span>
            <span class="talent-lv">LV.${lv} / ${t.maxLevel}</span>
          </div>
          <div class="talent-desc">${t.desc}</div>
          <button class="btn-secondary" data-talent="${t.id}" ${isMax || this.storage.data.feathers < cost ? 'disabled' : ''}>
            ${isMax ? '已满级' : `升级 · 🪶 ${cost}`}
          </button>
        </div>
      `;
    }).join('');

    this.el.talentGrid.querySelectorAll('button[data-talent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = TALENTS.find((item) => item.id === btn.dataset.talent);
        const lv = this.storage.data.talents[t.id] || 0;
        const cost = getTalentCost(t, lv);
        if (lv < t.maxLevel && this.storage.spendFeathers(cost)) {
          this.storage.data.talents[t.id] = lv + 1;
          this.storage.save();
          this._renderTalents();
        }
      });
    });
  }

  _resetTalents() {
    let refund = 0;
    for (const t of TALENTS) {
      const lv = this.storage.data.talents[t.id] || 0;
      for (let i = 0; i < lv; i++) {
        refund += getTalentCost(t, i);
      }
    }
    this.storage.data.talents = {};
    this.storage.addFeathers(refund);
    this._renderTalents();
  }

  openCodex() {
    this.el.codexList.innerHTML = BASE_WEAPON_IDS.map((wid) => {
      const base = WEAPONS[wid];
      const passive = PASSIVES[base.passiveId];
      const evo = WEAPONS[base.evolvedId];
      return `
        <div class="codex-row">
          <div class="codex-formula">
            <span>${renderIconHtml(base, 'ui-icon-sm')} ${base.name} (LV.5)</span>
            <span>+</span>
            <span>${renderIconHtml(passive, 'ui-icon-sm')} ${passive.name}</span>
            <span>＝</span>
            <span class="codex-evo">${renderIconHtml(evo, 'ui-icon-sm')} ${evo.name}</span>
          </div>
          <div class="section-hint">${evo.desc}</div>
        </div>
      `;
    }).join('');
    this.el.codexModal.classList.remove('hidden');
  }

  async openRanks() {
    this.el.rankModal.classList.remove('hidden');
    const { source, list } = await this.discuz.fetchLeaderboard(this.storage.data.localRanks);
    this.el.rankSourceTip.textContent = source === 'discuz'
      ? '已实时连接 Discuz 游戏中心全服排行榜'
      : '当前展示本地战绩与示例榜单，接入 Discuz 插件后自动同步全服数据';

    this.el.rankList.innerHTML = list.map((r, idx) => `
      <div class="rank-row">
        <div class="rank-left">
          <div class="rank-num">${idx + 1}</div>
          <div>
            <strong>${escapeHtml(r.username)}</strong>
            <div class="section-hint">${escapeHtml(r.characterName)} · ${escapeHtml(r.stageName)}</div>
          </div>
        </div>
        <div class="section-hint">${r.isPlatformRow ? `🏆 ${Number(r.score || 0).toLocaleString()} 分` : `⏱ ${formatTime(r.elapsed)} · 💀 ${Number(r.kills || 0)} · 评级 ${escapeHtml(r.rank)}`}</div>
      </div>
    `).join('');
  }
}
