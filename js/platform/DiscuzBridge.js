import { WEAPONS } from '../data/weapons.js';
import { getStigmaById } from '../data/stigmata.js';

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Discuz 游戏中心平台桥接层
 * - 当运行于 Discuz gamecenter iframe (?gc=1) 内时，自动通过 postMessage 对接 GameCenter SDK
 * - 当独立双击本地运行时，自动平滑降级为本地模式
 */
export class DiscuzBridge {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.isEmbedded = window.parent !== window && new URLSearchParams(location.search).get('gc') === '1';
    this.uid = 0;
    this.username = '圣域旅人';
    this.best = null;
    this.rivals = [];
    this.lastRunGuest = true;

    this._pendingStart = null;
    this._pendingSubmit = null;

    if (this.isEmbedded) {
      this._bindHostMessages();
      this._postToHost('ready', {});
    }
  }

  _postToHost(type, payload = {}) {
    if (!this.isEmbedded) return;
    window.parent.postMessage({ source: 'angel_survivors_game', type, payload }, window.location.origin);
  }

  _bindHostMessages() {
    window.addEventListener('message', (ev) => {
      if (ev.origin !== window.location.origin || ev.source !== window.parent) return;
      const msg = ev.data;
      if (!msg || msg.source !== 'dz_gamecenter_host') return;
      const p = msg.payload || {};

      if (msg.type === 'init') {
        this.uid = Number(p.uid) || 0;
        this.best = p.best ?? null;
        this.rivals = Array.isArray(p.rivals) ? p.rivals : [];
        this.username = this.uid > 0 ? `论坛骑士 #${this.uid}` : '圣域游客';
        this.callbacks.onHostInit?.(this);
      } else if (msg.type === 'start_ack') {
        this.lastRunGuest = !!p.guest;
        if (this._pendingStart) {
          this._pendingStart(p);
          this._pendingStart = null;
        }
      } else if (msg.type === 'submit_ack') {
        if (Array.isArray(p.rivals)) {
          this.rivals = p.rivals;
        }
        if (this._pendingSubmit) {
          this._pendingSubmit(p);
          this._pendingSubmit = null;
        }
      } else if (msg.type === 'pause_game') {
        this.callbacks.onForcePause?.();
      }
    });
  }

  /**
   * 每局开局向 Discuz 游戏中心申请一次性凭证
   */
  startRun() {
    if (!this.isEmbedded) {
      return Promise.resolve({ ok: true, guest: true, seed: 0 });
    }
    return new Promise((resolve) => {
      this._pendingStart = resolve;
      this._postToHost('start_run', {});
      setTimeout(() => {
        if (this._pendingStart) {
          this._pendingStart({ ok: false, guest: true, seed: 0 });
          this._pendingStart = null;
        }
      }, 4000);
    });
  }

  /**
   * 结算提交成绩至 Discuz 游戏中心（由 verify.php 校验并计入日/周/总榜）
   */
  submitScore(payload) {
    if (!this.isEmbedded) {
      return Promise.resolve({ ok: false, offline: true });
    }
    return new Promise((resolve) => {
      this._pendingSubmit = resolve;
      this._postToHost('submit_run', payload);
      setTimeout(() => {
        if (this._pendingSubmit) {
          this._pendingSubmit({ ok: false, msg: '提交超时' });
          this._pendingSubmit = null;
        }
      }, 6000);
    });
  }

  async fetchLeaderboard(localRanks = []) {
    if (this.isEmbedded && this.rivals.length > 0) {
      return {
        source: 'discuz',
        list: this.rivals.slice(0, 20).map((r) => ({
          username: r.n || `UID ${r.u}`,
          characterName: 'Discuz 周榜',
          stageName: `积分 ${r.s}`,
          elapsed: 0,
          kills: 0,
          rank: '★',
          score: Number(r.s) || 0,
          isPlatformRow: true,
        })),
      };
    }

    const mock = [
      { username: '炽天使长·艾莉丝', characterName: '塞拉菲娜', stageName: '失落圣堂外苑', elapsed: 278, kills: 2673, rank: 'S', score: 43200 },
      { username: '圣殿骑士团长', characterName: '米迦勒', stageName: '血月钟楼回廊', elapsed: 265, kills: 2120, rank: 'S', score: 38900 },
      { username: '星辉守望者', characterName: '拉斐尔', stageName: '失落圣堂外苑', elapsed: 245, kills: 1680, rank: 'A', score: 26400 },
    ];
    const merged = [...localRanks, ...mock]
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    return { source: 'local', list: merged };
  }

  /**
   * 生成精排版 Discuz 论坛战报 BBCode 并复制到剪贴板，零侵入发帖流程
   */
  async copyForumReportBBCode(report) {
    const stars = '★'.repeat(report.charStar || 1) + '☆'.repeat(5 - (report.charStar || 1));
    const stigmataText = (report.equippedStigmata || [])
      .map((id) => getStigmaById(id)?.name)
      .filter(Boolean)
      .join(' / ') || '无';

    const weaponLines = [...(report.weapons || [])]
      .sort((a, b) => b.damage - a.damage)
      .map((w) => {
        const def = WEAPONS[w.id];
        const tag = def?.isEvolved ? '[color=#e6a23c][b]★超武[/b][/color]' : `LV.${w.level}`;
        return `[*] ${def?.name || w.id} (${tag}) — 伤害：[b]${w.damage.toLocaleString()}[/b]`;
      })
      .join('\n');

    const bbcode = [
      `[b][size=4][color=#d4942a]✦《天使幸存者》圣域战报 · 评级 ${report.rank || 'S'} ✦[/color][/size][/b]`,
      `[quote]出战天使：[b]${report.character.title}·${report.character.name}[/b] (${stars})`,
      `战场模式：[b]${report.stage.name} · ${report.mode?.name || '标准模式'}[/b]`,
      `战绩总览：生存 [b]${formatTime(report.elapsed)}[/b] ｜ 净化魔物 [b]${report.kills}[/b] ｜ 最终等级 [b]LV.${report.level}[/b] ｜ 结果：[b]${report.victory ? '成功净化萨麦尔！' : '奋战撤离'}[/b]`,
      `佩戴圣痕：${stigmataText}[/quote]`,
      `[b]⚔️ 武器伤害统计（DPS）[/b]`,
      `[list]`,
      weaponLines,
      `[/list]`,
      `[i]（可附上传刚才保存的高清 PNG 战报海报图一起晒构筑！）[/i]`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(bbcode);
      return {
        ok: true,
        message: '已复制 Discuz 论坛战报 BBCode 到剪贴板！\n到论坛发帖直接粘贴即可，建议搭配「🖼️ 生成/保存战报图」上传战报海报。',
      };
    } catch {
      window.prompt('复制以下 Discuz 论坛战报 BBCode：', bbcode);
      return { ok: true, message: '' };
    }
  }
}
