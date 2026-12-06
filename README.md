# dz-gamecenter

Discuz! X5「游戏中心」插件的开发仓库 —— 天使动漫游戏中心项目。

> **私有自用仓库，不对外分发。**
> 插件原始代码版权归原作者 **Carinoasd** 所有（各文件头保留 `(C) 2026 Carinoasd`）。
> 本仓库仅在本项目范围内做二次开发，不公开发布、不发布修改版。

---

## 游戏一览

下表汇总本地论坛已有的游戏，供讨论新玩法时查重。难度和规则变体合在同一行。GitHub 入口指向目前可查的源码或交接，标「本地」的条目可按游戏标识在测试站查阅。

| 游戏 | 类型 | 核心玩法 | 查阅入口 |
| --- | --- | --- | --- |
| 天使扫雷 | 扫雷 | 在 16×16 雷区避开 40 颗雷，翻开全部安全格，比完成用时。 | [默认分支](source/plugin/gamecenter/games/minesweeper/) |
| 翻牌记忆配对 | 记忆配对 | 翻开角色牌找相同的一对，尽量少翻错。另有每日同牌挑战。 | [默认分支](source/plugin/gamecenter/games/memory/) |
| 天使消消乐 | 交换三消 | 每日同盘，30 步内收集星光，用连消和特效组合得分。 | 本地 `angel_match` |
| 天使合成大西瓜 | 物理合成 | 投入水果并合并同类，两颗西瓜相碰会移出果篮。含 90 手与不限手数两种模式。 | 本地 `angel_melon_90` / `angel_melon` |
| 滑块消除 | 滑块消除 | 在 9×9 棋盘横移已有彩块，填满整行后消除，利用下落连锁与技能得分。 | 本地 `slide_blocks` |
| 俄罗斯方块 | 落块拼行 | 移动、旋转从上方落下的方块，拼满横行消除，分数越高下落越快。 | [平台分支](https://github.com/avgdaren/dz-gamecenter/tree/platform/1.8.x/source/plugin/gamecenter/games/tetris) |
| 贪食蛇 | 街机反应 | 操控不断变长和加速的蛇吃食物与限时金星，避开墙壁和蛇身。 | [默认分支](source/plugin/gamecenter/games/snake/) |
| 天使打捞队 | 定时打捞 | 60 秒内手动出网，避开石头，连捞鱼类和宝物冲分。另有每日同图。 | 本地 `salvage` |
| 星光弹珠弹射 | 弹射撞钉 | 用 10 颗星珠瞄准撞钉，利用刷新钉、连锁和三珠齐发叠分。 | 本地 `star_peggle` |
| 好友五子棋 | 双人棋类 | 与论坛好友开房对弈，黑白轮流落子，先连成五子的一方获胜。 | [默认分支](source/plugin/gamecenter/games/gomoku/) |
| 黑白棋 | 双人棋类 | 在 8×8 棋盘夹击翻子，终局子多者胜，支持好友约战和自动匹配。 | [平台分支](https://github.com/avgdaren/dz-gamecenter/tree/platform/1.8.x/source/plugin/gamecenter/games/reversi) |
| 天使水族馆 | 放置养成 | 在线和离线都能自动钓鱼，收集鱼类、装饰并布置自己的鱼缸。 | [水族馆交接 #87](https://github.com/avgdaren/dz-gamecenter/pull/87) |
| 天使弹幕 | 弹幕躲避 | 纯躲避玩法，靠走位穿过轮换弹幕和头目战，擦弹加分。 | [平台分支](https://github.com/avgdaren/dz-gamecenter/tree/platform/1.8.x/source/plugin/gamecenter/games/danmaku) |
| 天使弹幕祭 | 弹幕射击 | 自动射击、集中走位、升级火力和释放大招，连续打四关。三档难度各有榜单。 | [论坛版交接 #83](https://github.com/avgdaren/dz-gamecenter/pull/83) |
| 天使幸存者 | 生存割草 | 移动走位，武器自动攻击。升级并组合能力进化超武，用觉醒爆发迎战最终头目。 | [独立版分支](https://github.com/avgdaren/dz-gamecenter/tree/feat/angel-survivors) |
| 天使讨伐令 | 回合制首领战 | 单人或双人合作讨伐首领，每轮根据预告选择攻击、守护或恢复。 | [默认分支](source/plugin/gamecenter/games/raid/) · [新版交接 #85](https://github.com/avgdaren/dz-gamecenter/pull/85) |

版本、同步与验收进度见 [GitHub 版本索引 #88](https://github.com/avgdaren/dz-gamecenter/issues/88)。新增游戏时在本表补上一行。

---

## 这是什么

在 Discuz! X5 论坛上做「浏览器点开即玩」的小游戏，从**单人打榜**逐步扩到**双人对战**。

- 运行环境：Discuz! X5.0.4.Open / PHP 8.3 / MariaDB 10.11 / nginx
- 部署路径：`<站点根>/source/plugin/gamecenter/`
- 前台入口：`plugin.php?id=gamecenter`
- 后台入口：插件 → 游戏中心 → 遊戲管理

早期开发与验收记录见 [docs/STATE.md](docs/STATE.md)。

---

## 目录结构

| 路径 | 内容 |
|---|---|
| `source/plugin/gamecenter/` | 插件完整源码（保持部署时的相对路径） |
| `docs/PLAN.md` | 范围、里程碑、验收标准 |
| `docs/STATE.md` | 当前已验收提交、进行中工作、阻塞点 |
| `docs/ENVIRONMENT.md` | 版本、扩展、部署方式、复现命令（**不含任何凭据**） |
| `docs/schema/` | 插件自有表的 DDL（无数据） |
| `tools/` | 部署 / 回滚辅助脚本（按需增加） |
| `AGENTS.md` | 协作与代码约束（**动代码前先读**） |

---

## 本地部署

本机 git 直连 github.com 会超时，**所有 git 操作必须带代理**：

```powershell
git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 clone https://github.com/avgdaren/dz-gamecenter.git
```

部署到本地测试站（`E:\dzx5-env\www\`）：

```powershell
robocopy source\plugin\gamecenter E:\dzx5-env\www\source\plugin\gamecenter /E /COPY:DAT /R:1 /W:1
```

改完直接刷新页面生效（opcache `revalidate_freq=0`），不用重启。

站点启停：`E:\dzx5-env\start.bat` / `stop.bat` / `status.bat`

---

## 开发入口（给要写新游戏/新功能的人）

- 插件自带的开发规范：`source/plugin/gamecenter/DEVELOP.md`（最权威，先读它）
- 前台 SDK：`source/plugin/gamecenter/static/gc.js`（134 行，API 全在这）
- 后端核心：`source/plugin/gamecenter/lib/core.php`
- 最简示例：`source/plugin/gamecenter/games/_example/`
- 带服务端校验的完整例子：`source/plugin/gamecenter/games/snake/`


## 五子棋候选版

本分支新增好友五子棋房间与三张联机表，插件候选版本 1.2.0。现有单机 SDK、memory 与 snake 保持原样；部署需要完整插件升级，不能只复制游戏目录。

- 规则、接口、升级与回退：[docs/V1A-GOMOKU.md](docs/V1A-GOMOKU.md)
- 自测结果、隔离数据库测试与小蓝验收：[tests/gomoku/README.md](tests/gomoku/README.md)
- 本轮不发对战积分，不写单机最高分榜；通过本地集成验收后再合入 main。


## 天使讨伐令 P2 论坛联机候选

以 P1 `62bc37536b8078a1584cd72d505d065efc8fe3f5` 为基线，新增论坛单人／双人合作邀请、服务器结算、刷新恢复、幂等和独立结果。插件候选 1.3.0，raid 0.1.0；新增三张独立表，原9表不ALTER，首版不发积分。[Issue #15](https://github.com/avgdaren/dz-gamecenter/issues/15) 对应分支 `feat/issue-15-raid-p2`；以P1分支为PR基线，尚未部署或合并。

- [完整变更、部署／回退与小蓝验收单](docs/raid/P2-HANDOFF.md)
- [隔离测试复现与边界](tests/raid/P2-README.md)
- 用户已选幽月立绘 C；原图尚未入库，本轮保留明确占位，不能称为美术定稿。
