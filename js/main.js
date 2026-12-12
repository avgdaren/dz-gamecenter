import { EventBus } from './core/EventBus.js';
import { GameLoop } from './core/GameLoop.js';
import { InputManager } from './core/InputManager.js';
import { AudioManager } from './core/AudioManager.js';
import { getCharacterById } from './data/characters.js';
import { getStageById } from './data/enemies.js';
import { WEAPONS } from './data/weapons.js';
import { World } from './game/World.js';
import { Renderer } from './game/Renderer.js';
import { StorageAdapter } from './platform/StorageAdapter.js';
import { DiscuzBridge } from './platform/DiscuzBridge.js';
import { UIManager } from './ui/UIManager.js';

class AngelSurvivorsApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.bus = new EventBus();
    this.audio = new AudioManager();
    this.storage = new StorageAdapter();
    this.discuz = new DiscuzBridge({
      onHostInit: () => this.ui?.renderLobby(),
      onForcePause: () => {
        if (this.state === 'playing') this._togglePause();
      },
    });
    this.renderer = new Renderer(this.canvas);

    this.world = null;
    this.state = 'lobby'; // 'lobby' | 'playing' | 'paused' | 'modal' | 'result'
    this.pendingLevelUps = 0;
    this.currentRunSeed = 0;

    this.input = new InputManager(this.canvas, {
      onUltimate: () => this._handleUltimate(),
      onPause: () => this._togglePause(),
    });

    this.ui = new UIManager({
      storage: this.storage,
      discuz: this.discuz,
      callbacks: {
        onStartGame: (charId, stageId, modeId) => this.startRun(charId, stageId, modeId),
        onToggleAudio: () => this.audio.toggleMute(),
        onTogglePause: () => this._togglePause(),
        onUltimate: () => this._handleUltimate(),
        onModalClosed: () => this._resumeFromModal(),
        onQuitRun: () => this._forceQuitRun(),
      },
    });

    this.loop = new GameLoop(
      (dt) => this._update(dt),
      () => this._render()
    );

    this._bindWorldEvents();
    this.loop.start();
  }

  _bindWorldEvents() {
    this.bus.on('banner', (text) => this.ui.showBanner(text));

    this.bus.on('ultimate_cutin', ({ character }) => {
      this.ui.showUltimateCutin(character);
    });

    this.bus.on('level_up', () => {
      this.pendingLevelUps += 1;
      if (this.state === 'playing') {
        this._openNextLevelUp();
      }
    });

    this.bus.on('open_chest', () => {
      if (!this.world || this.state !== 'playing') return;
      this.state = 'modal';
      this.loop.setPaused(true);

      const rewards = [];
      const evolvable = this.world.weapons.getEvolvableWeapons();
      if (evolvable.length > 0) {
        const evolvedDef = this.world.weapons.evolveWeapon(evolvable[0]);
        if (evolvedDef) {
          this.audio.playEvolve();
          rewards.push({
            isEvolution: true,
            icon: evolvedDef.icon,
            iconUrl: evolvedDef.iconUrl,
            title: `超武进化：${evolvedDef.name}`,
            desc: evolvedDef.desc,
          });
        }
      } else {
        const choices = this.world.weapons.generateUpgradeChoices(1);
        if (choices[0]) {
          this.world.weapons.applyChoice(choices[0]);
          this.audio.playLevelUp();
          rewards.push({
            icon: choices[0].icon,
            iconUrl: choices[0].iconUrl,
            title: `${choices[0].name} (${choices[0].levelText})`,
            desc: choices[0].desc,
          });
        }
      }

      // 附赠圣羽与生命恢复
      const bonusFeathers = 8;
      this.world.runFeathers += bonusFeathers;
      this.world.player.heal(this.world.player.stats.maxHp * 0.25);
      rewards.push({
        icon: '🪶',
        iconUrl: './assets/pickups/holy_feather.png',
        title: `圣辉赐福 +${bonusFeathers} 圣羽`,
        desc: '同时恢复 25% 最大生命值。',
      });

      this.ui.showChestModal(rewards);
    });

    this.bus.on('game_over', (report) => {
      this.state = 'result';
      this.loop.setPaused(true);
      this.audio.playBgm('lobby');
      this.storage.addFeathers(report.feathersEarned);

      const evolvedCount = (report.weapons || []).filter((w) => WEAPONS[w.id]?.isEvolved).length;
      const modeMult = report.mode?.id === 'hard' ? 1.45 : 1.0;
      const stageMult = report.stage?.id === 'blood_belfry' ? 1.15 : 1.0;
      const baseScore =
        Math.round(report.elapsed) * 15 +
        report.kills * 12 +
        evolvedCount * 800 +
        (report.victory ? 5000 : 0);
      const score = Math.round(baseScore * modeMult * stageMult);
      const rank = report.victory ? 'S' : report.elapsed >= 180 ? 'A' : report.elapsed >= 90 ? 'B' : 'C';

      const entry = {
        username: this.discuz.username,
        characterName: report.character.name,
        stageName: `${report.stage.name} (${report.mode?.name || '标准'})`,
        elapsed: Math.round(report.elapsed),
        kills: report.kills,
        rank,
        score,
      };
      this.storage.recordRun(entry);

      // 计算与 verify.php 完全一致的 Park-Miller 种子绑定指纹
      const bt = report.bossTelemetry || {};
      const elapsedInt = Math.round(report.elapsed);
      const damageInt = Math.round(report.totalDamage || 0);
      const bossHp = Math.round(bt.maxHp || 0);
      const bossDmg = Math.round(bt.damageDealt || 0);
      const bossSpawnAt = Math.round(bt.spawnAt || 0);
      const bossPhase2At = Math.round(bt.phase2At || 0);
      const bossKillAt = Math.round(bt.killAt || 0);
      const victoryInt = report.victory ? 1 : 0;

      const weaponsStr = (report.weapons || [])
        .map((w) => `${w.id}:${w.level}:${Math.round(w.damage || 0)}`)
        .join(',');
      const timelineStr = (report.timeline || [])
        .map((pt) => `${pt.t}:${pt.k}:${pt.lv}:${pt.d}`)
        .join(',');

      const sig = this._computeVerifySig(this.currentRunSeed, [
        elapsedInt,
        report.kills,
        report.level,
        damageInt,
        evolvedCount,
        victoryInt,
        bossHp,
        bossDmg,
        bossKillAt,
      ]);

      // 提交给 Discuz 游戏中心 verify.php (v2) 校验并计入日/周/总榜
      this.discuz.submitScore({
        v: 2,
        score,
        mode: report.mode?.id || 'standard',
        stage: report.stage.id,
        char: report.character.id,
        charStar: report.charStar || 1,
        elapsed: elapsedInt,
        kills: report.kills,
        level: report.level,
        damage: damageInt,
        evolved: evolvedCount,
        victory: victoryInt,
        bossHp,
        bossDmg,
        bossSpawnAt,
        bossPhase2At,
        bossKillAt,
        weapons: weaponsStr,
        timeline: timelineStr,
        sig,
      });

      this.ui.showResultModal(report);
    });
  }

  _computeVerifySig(seed, nums) {
    let s = Math.max(1, Number(seed) || 1) % 2147483647;
    for (let i = 0; i < nums.length; i++) {
      const v = Math.abs(Math.trunc(Number(nums[i]) || 0)) % 2147483647;
      s = ((s + v + (i + 1) * 131) % 2147483647);
      if (s <= 0) s = 1;
      s = (s * 48271) % 2147483647;
    }
    return s;
  }

  startRun(charId, stageId, modeId = 'standard') {
    this.audio.unlock();
    this.currentRunSeed = 0;
    this.discuz.startRun().then((ack) => {
      if (ack && ack.seed) this.currentRunSeed = Number(ack.seed) || 0;
    });
    const character = getCharacterById(charId);
    const stage = getStageById(stageId);

    this.pendingLevelUps = 0;
    this.world = new World({
      character,
      stage,
      modeId,
      talentLevels: this.storage.data.talents,
      charStar: this.storage.getCharStar(charId),
      equippedStigmata: this.storage.data.equippedStigmata,
      bus: this.bus,
      audio: this.audio,
    });

    this.state = 'playing';
    this.audio.setBgmDucking(false);
    this.audio.playBgm('battle', 700);
    this.ui.showBattleHUD(stage);
    this.ui.updateHUD(this.world, true);
    this.ui.showBanner(`✦ ${stage.name} · ${this.world.mode.name}开始！`);
    this.loop.setPaused(false);
  }

  _openNextLevelUp() {
    if (!this.world || this.pendingLevelUps <= 0) return;
    this.pendingLevelUps -= 1;
    this.state = 'modal';
    this.loop.setPaused(true);
    this.audio.setBgmDucking(true);

    const renderChoices = () => {
      const choices = this.world.weapons.generateUpgradeChoices(3);
      this.ui.showLevelUpModal(
        choices,
        this.world.rerollsLeft,
        (picked) => {
          this.world.weapons.applyChoice(picked);
          if (this.pendingLevelUps > 0) {
            this._openNextLevelUp();
          } else {
            this._resumeFromModal();
          }
        },
        () => {
          if (this.world.rerollsLeft > 0) {
            this.world.rerollsLeft -= 1;
            this.audio.playGem();
            renderChoices();
          }
        }
      );
    };
    renderChoices();
  }

  _resumeFromModal() {
    if (!this.world || this.world.isFinished) return;
    this.state = 'playing';
    this.audio.setBgmDucking(false);
    this.ui.updateHUD(this.world, true);
    this.loop.setPaused(false);
  }

  _togglePause() {
    if (!this.world) return;
    if (this.state === 'playing') {
      this.state = 'paused';
      this.loop.setPaused(true);
      this.audio.setBgmDucking(true);
      this.ui.showPauseModal(this.world, true);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.ui.showPauseModal(this.world, false);
      this.audio.setBgmDucking(false);
      this.loop.setPaused(false);
    }
  }

  _forceQuitRun() {
    if (!this.world) return;
    this.world._finishRun(false);
  }

  _handleUltimate() {
    if (this.state !== 'playing' || !this.world) return;
    this.world.triggerUltimate();
  }

  _update(dt) {
    if (this.state !== 'playing' || !this.world) return;
    const moveVec = this.input.getMoveVector();
    this.world.update(dt, moveVec);
    this.ui.updateHUD(this.world);
  }

  _render() {
    this.renderer.render(this.world, this.input);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__angelSurvivors = new AngelSurvivorsApp();
});
