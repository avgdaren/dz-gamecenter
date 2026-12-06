# 天使幸存者（Angel Survivors）

Discuz 游戏中心独立项目 —— 二次元圣洁奇幻 × 经典割草肉鸽（Bullet Heaven / Roguelite）。  
采用**纯 HTML5 / 原生 ES Modules / Canvas 2D + DOM UI**，**零构建步骤**，可直接放入 Discuz 站点目录或独立静态目录运行。

## 快速运行（本地试玩）

由于浏览器安全策略限制 `file://` 协议直接加载 ES Modules，本地试玩请启动任意静态 HTTP 服务：

```powershell
# 方式 1：Python（推荐）
python -m http.server 8080

# 方式 2：Node.js
npx serve -l 8080 .
```

然后浏览器访问 `http://localhost:8080` 即可试玩。

## 操作说明

- **移动**：PC 端使用 `WASD` 或方向键；手机/触屏在画面任意位置按住拖动即可唤出虚拟摇杆。
- **羽翼解放（觉醒爆发）**：击杀魔物积攒右下角能量至 100%，按 `Space` 或点击觉醒按钮触发角色立绘 Cut-in 与爆发技能。
- **暂停**：按 `ESC` 或点击右上角暂停按钮。
- **超武进化**：将基础武器升至 `LV.5` 且持有对应圣物后，拾取精英魔物掉落的「圣辉宝箱」即可进化为超武。

## 替换二次元高清立绘

角色立绘配置位于 [characters.js](js/data/characters.js)：
- 将透明底 PNG 立绘放入 `assets/characters/`（如 `assets/characters/seraphina.png`）；
- 在对应角色配置中填写 `portraitUrl: './assets/characters/seraphina.png'`，大厅与觉醒 Cut-in 将自动切换为高清立绘。

## Discuz 游戏中心对接入口

在 Discuz 模板页引入游戏前注入全局配置即可自动启用在线排行榜与战报一键发帖能力：

```html
<script>
  window.DZ_GAME_CONFIG = {
    uid: 1001,
    username: '玩家昵称',
    avatar: '',
    formhash: 'discuz_formhash',
    apiUrl: '/plugin.php?id=angel_survivors:api'
  };
</script>
```

## 项目文档

- 总体游戏策划与技术架构：[docs/01-游戏总体规划.md](docs/01-游戏总体规划.md)
