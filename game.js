/**
 * 遊戲中心 gamecenter — 天使幸存者前台宿主適配層
 * 透過 iframe 隔離原生 ES Modules 與樣式，並以 postMessage 完整對接 GameCenter SDK
 *
 * 作者：avg达人 / 小双 / 小典（適配 Carinoasd 的 gamecenter）
 */
(function () {
  if (typeof GameCenter === 'undefined' || !GameCenter.register) return;

  // 自動推算當前遊戲目錄 URL（相容任意子目錄部署）
  var scriptEl = document.currentScript;
  var baseUrl = '';
  if (scriptEl && scriptEl.src) {
    baseUrl = scriptEl.src.replace(/[^/]+(\?.*)?$/, '');
  } else {
    baseUrl = 'source/plugin/gamecenter/games/angel_survivors/';
  }

  GameCenter.register('angel_survivors', function (stage, api) {
    stage.innerHTML = '';

    var wrap = document.createElement('div');
    wrap.className = 'as-gc-wrap';

    var toolbar = document.createElement('div');
    toolbar.className = 'as-gc-toolbar';
    toolbar.innerHTML =
      '<span class="as-gc-tip">✦ WASD/方向键移动 · Space 羽翼解放 · 建议点击右侧全屏体验</span>' +
      '<button type="button" class="gc-btn gc-ghost as-gc-fs-btn">⛶ 全屏游玩</button>';

    var frameBox = document.createElement('div');
    frameBox.className = 'as-gc-frame-box';

    var iframe = document.createElement('iframe');
    iframe.className = 'as-gc-iframe';
    iframe.src = baseUrl + 'index.html?gc=1';
    iframe.setAttribute('allowfullscreen', 'true');
    iframe.setAttribute('scrolling', 'no');

    frameBox.appendChild(iframe);
    wrap.appendChild(toolbar);
    wrap.appendChild(frameBox);
    stage.appendChild(wrap);

    var fsBtn = toolbar.querySelector('.as-gc-fs-btn');
    fsBtn.addEventListener('click', function () {
      if (document.fullscreenElement) {
        document.exitFullscreen && document.exitFullscreen();
      } else if (frameBox.requestFullscreen) {
        frameBox.requestFullscreen();
      } else if (iframe.requestFullscreen) {
        iframe.requestFullscreen();
      }
    });

    var activeRunInfo = null;
    var submittedForRun = false;

    function postToGame(type, payload) {
      if (!iframe.contentWindow) return;
      iframe.contentWindow.postMessage({ source: 'dz_gamecenter_host', type: type, payload: payload || {} }, window.location.origin);
    }

    window.addEventListener('message', function (ev) {
      if (ev.origin !== window.location.origin || ev.source !== iframe.contentWindow) return;
      var msg = ev.data;
      if (!msg || msg.source !== 'angel_survivors_game') return;

      if (msg.type === 'ready') {
        postToGame('init', {
          uid: api.uid || 0,
          best: api.best,
          mobile: !!api.mobile,
          rivals: Array.isArray(api.rivals) ? api.rivals : [],
        });
      } else if (msg.type === 'start_run') {
        activeRunInfo = null;
        submittedForRun = false;
        api.start().then(function (info) {
          activeRunInfo = info || null;
          postToGame('start_ack', {
            ok: !!info,
            guest: info ? !!info.guest : true,
            seed: info ? info.seed : 0,
          });
        }).catch(function () {
          postToGame('start_ack', { ok: false, guest: true, seed: 0 });
        });
      } else if (msg.type === 'submit_run') {
        if (!activeRunInfo || submittedForRun) {
          postToGame('submit_ack', { ok: false, reason: 'no_token' });
          return;
        }
        submittedForRun = true;
        var p = msg.payload || {};
        var submitData = {
          v: 2,
          score: Math.round(Number(p.score) || 0),
          mode: String(p.mode || 'standard'),
          stage: String(p.stage || 'cathedral_yard'),
          char: String(p.char || 'seraphina'),
          charStar: Math.round(Number(p.charStar) || 1),
          elapsed: Math.round(Number(p.elapsed) || 0),
          kills: Math.round(Number(p.kills) || 0),
          level: Math.round(Number(p.level) || 1),
          damage: Math.round(Number(p.damage) || 0),
          evolved: Math.round(Number(p.evolved) || 0),
          victory: p.victory ? 1 : 0,
          bossHp: Math.round(Number(p.bossHp) || 0),
          bossDmg: Math.round(Number(p.bossDmg) || 0),
          bossSpawnAt: Math.round(Number(p.bossSpawnAt) || 0),
          bossPhase2At: Math.round(Number(p.bossPhase2At) || 0),
          bossKillAt: Math.round(Number(p.bossKillAt) || 0),
          weapons: String(p.weapons || '').slice(0, 600),
          timeline: String(p.timeline || '').slice(0, 2000),
          sig: Math.round(Number(p.sig) || 0),
        };
        var title = p.victory ? '圣域凯旋 · 击败萨麦尔' : '战局结算';
        api.submit(activeRunInfo, submitData, title).then(function (res) {
          postToGame('submit_ack', {
            ok: !!(res && res.ok),
            score: res ? res.score : submitData.score,
            rank: res ? res.rank : null,
            newbest: !!(res && res.newbest),
            rewardtext: res ? res.rewardtext : '',
            rivals: res && Array.isArray(res.rivals) ? res.rivals : (api.rivals || []),
            msg: res ? res.msg : '',
          });
        }).catch(function () {
          postToGame('submit_ack', { ok: false, msg: '提交成绩失败' });
        });
      }
    });

    // 切分頁時自動通知遊戲暫停
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        postToGame('pause_game', {});
      }
    });
  });
})();
