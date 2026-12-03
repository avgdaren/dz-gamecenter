/* (C) 2026 Carinoasd. 四关论坛入口：小典 / Codex。 */
(function () {
  'use strict';
  const entry = new URL(document.currentScript.src);
  const keys = { easy: 'angel_danmaku', normal: 'angel_danmaku_normal', hard: 'angel_danmaku_hard' };
  const { gkey, difficulty } = window.__DANMAKU_ENTRY__ || { gkey: keys.easy, difficulty: 'easy' };
  const maxFrames = 75000;

  function encode(frames) {
    const bytes = new Uint8Array(frames.length * 5);
    const view = new DataView(bytes.buffer);
    frames.forEach(({dx, dy, flags}, i) => {
      view.setInt16(i * 5, dx, true);
      view.setInt16(i * 5 + 2, dy, true);
      view.setUint8(i * 5 + 4, flags);
    });
    let text = '';
    for (let offset = 0; offset < bytes.length; offset += 4096) {
      text += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
    }
    return btoa(text);
  }

  function createRun(api, story) {
    let opened;
    let finished = false;
    const frames = [];
    return {
      begin() {
        if (!opened) opened = api.start().catch(() => null);
      },
      record(input) {
        if (frames.length <= maxFrames) frames.push(input);
      },
      async finish(outcome, score) {
        if (finished || !['clear', 'dead', 'timeout'].includes(outcome)
            || !frames.length || frames.length > maxFrames) return '本局未提交';
        finished = true;
        const info = await opened;
        if (!info?.token || info.guest) return info?.guest ? '登录后成绩才会记录' : '本局未取得开局凭证';
        const replay = JSON.stringify({ version: 5, difficulty, story,
          ticks: frames.length, input: encode(frames), outcome, score });
        const result = await api.submit(info, { replay, score }, '天使弹幕祭 · ' + difficulty);
        return result?.ok ? '本局成绩已记录：' + result.score.toLocaleString('zh-CN') + ' 分'
          : (result?.msg || '本局成绩未能记录');
      },
    };
  }

  GameCenter.register(gkey, function (stage, api) {
    const frame = document.createElement('iframe');
    const url = new URL('campaign/v26-forum-072.html', entry);
    url.search = entry.search;
    url.searchParams.set('difficulty', difficulty);
    frame.title = '天使弹幕祭';
    frame.style.cssText = 'display:block;width:100%;height:640px;border:0;';
    frame.createDanmakuRun = (selected, story) => selected === difficulty ? createRun(api, story) : null;
    frame.addEventListener('load', function () {
      const game = frame.contentDocument?.getElementById('game-root');
      if (!game) {
        frame.replaceWith('天使弹幕祭载入失败，请刷新页面重试。');
        return;
      }
      const resize = () => {
        const height = Math.ceil(game.getBoundingClientRect().bottom) + 'px';
        if (frame.style.height !== height) frame.style.height = height;
      };
      new ResizeObserver(resize).observe(game);
      resize();
      game.addEventListener('click', function (event) {
        const selected = event.target.closest('[data-title-difficulty]')?.dataset.titleDifficulty;
        const key = keys[selected];
        if (!key || key === gkey) return;
        event.stopPropagation();
        const next = new URL(stage.dataset.url, location.href);
        next.searchParams.set('mod', 'play');
        next.searchParams.set('game', key);
        location.assign(next.href);
      }, true);
    }, { once: true });
    frame.src = url.href;
    stage.appendChild(frame);
  });
}());

