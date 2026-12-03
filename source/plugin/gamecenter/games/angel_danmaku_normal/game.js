/* 天使弹幕祭 · Normal 隐藏入口（复用 ../angel_danmaku/ 的 v14 运行文件） */
(function () {
  'use strict';
  var self = document.currentScript;
  var src = self && self.src ? self.src : '';
  var hit = src.match(/[?&]v=([^&]+)/);
  var version = hit ? hit[1] : '0';
  var cut = src.indexOf('/games/angel_danmaku_normal/');
  var pluginBase = cut >= 0 ? src.slice(0, cut + 1) : 'source/plugin/gamecenter/';
  window.__DANMAKU_ENTRY__ = { gkey: 'angel_danmaku_normal', difficulty: 'normal' };
  var s = document.createElement('script');
  s.src = pluginBase + 'games/angel_danmaku/game.js?v=' + encodeURIComponent(version);
  s.async = false;
  s.onerror = function () {
    var stage = document.getElementById('gc-stage');
    if (stage) stage.innerHTML = '<div style="padding:24px;color:#ffb4bd">天使弹幕祭 · Normal 载入失败：缺少 games/angel_danmaku/ 运行文件，请把两个目录一起安装。</div>';
  };
  document.head.appendChild(s);
})();
