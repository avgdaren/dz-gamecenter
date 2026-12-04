/**
 * Discuz 游戏中心平台桥接层
 * 接入 Discuz 插件时，只需在宿主模板注入 window.DZ_GAME_CONFIG = { uid, username, avatar, formhash, apiUrl }
 */
export class DiscuzBridge {
  constructor() {
    const cfg = window.DZ_GAME_CONFIG || {};
    this.enabled = Boolean(cfg.apiUrl && cfg.uid);
    this.uid = cfg.uid || 0;
    this.username = cfg.username || '圣域旅人';
    this.avatar = cfg.avatar || '';
    this.formhash = cfg.formhash || '';
    this.apiUrl = cfg.apiUrl || '';
  }

  async fetchLeaderboard(localRanks = []) {
    if (this.enabled) {
      try {
        const res = await fetch(`${this.apiUrl}?ac=rank`);
        const json = await res.json();
        if (json?.code === 0 && Array.isArray(json.data)) {
          return { source: 'discuz', list: json.data };
        }
      } catch {
        // 降级到本地榜单
      }
    }

    const mock = [
      { username: '炽天使长·艾莉丝', characterName: '塞拉菲娜', stageName: '失落圣堂外苑', elapsed: 900, kills: 1482, rank: 'S', score: 28500 },
      { username: '圣殿骑士团长', characterName: '米迦勒', stageName: '血月钟楼回廊', elapsed: 765, kills: 1120, rank: 'A', score: 21400 },
      { username: '星辉守望者', characterName: '拉斐尔', stageName: '失落圣堂外苑', elapsed: 612, kills: 860, rank: 'A', score: 15900 },
    ];
    const merged = [...localRanks, ...mock]
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    return { source: 'local', list: merged };
  }

  async submitScore(payload) {
    if (!this.enabled) return { ok: false, offline: true };
    try {
      const res = await fetch(`${this.apiUrl}?ac=submit_rank`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, formhash: this.formhash }),
      });
      return await res.json();
    } catch {
      return { ok: false, error: '网络请求失败' };
    }
  }

  async shareReportPost({ posterDataUrl, summaryText, runData }) {
    if (!this.enabled) {
      return {
        ok: false,
        offline: true,
        message: '当前为独立试玩模式，未连接 Discuz 论坛接口。你可以先点击「生成/保存战报图」下载 PNG 图片手动发帖，后续接入 server/api.php 后即可一键直发论坛！',
      };
    }

    try {
      const res = await fetch(`${this.apiUrl}?ac=share_post`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formhash: this.formhash,
          posterBase64: posterDataUrl,
          summaryText,
          runData,
        }),
      });
      return await res.json();
    } catch {
      return { ok: false, message: '分享发帖失败，请稍后重试。' };
    }
  }
}
