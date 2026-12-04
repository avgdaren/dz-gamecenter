# 《天使幸存者》美术交接与 GitHub 协作指南（To：小典）

> **项目定位**：Discuz 游戏中心 · 二次元圣洁奇幻 × 经典割草肉鸽（Bullet Heaven）  
> **技术栈**：纯原生 HTML5 / ES Modules / Canvas 2D + DOM UI（**零构建工具**，改完图刷新浏览器就能看效果）

---

## 一、项目当前进度（程序侧已就绪）

目前游戏的核心玩法循环、数值平衡、双端操控与局外养成框架已全部跑通，主要包括：
- **核心战斗**：6 分钟标准模式 + 15 分钟持久模式、PC 键鼠（`WASD`/方向键 + `Space` 觉醒）与移动端触屏虚拟摇杆、精英怪掉落宝箱、终局 Boss 萨麦尔（多阶段技能与红圈预警）。
- **构筑系统**：3 名出战天使（塞拉菲娜、米迦勒、拉斐尔）、6 组「基础武器 + 被动圣物 = 超武进化」、升级三选一 + 刷新机制。
- **局外养成**：天使 1★~5★ 圣翼突破、8 枚圣痕（战前 3 槽装配）、圣殿天赋树、超武图鉴、战报海报图生成。

---

## 二、本地预览方式（改完图自测效果）

由于浏览器安全策略限制直接双击 `index.html`（`file://`）无法加载 ES 模块，预览请用任意静态 HTTP 服务：

```powershell
# 在项目根目录运行（任选其一）
python -m http.server 8080
# 或
npx serve -l 8080 .
```

然后浏览器访问：`http://localhost:8080`（替换图片后建议按 `Ctrl + F5` 强刷清缓存）。

---

## 三、当前已有美术资产盘点

目前程序内已接入一批 AI 生成的基础立绘与地板纹理，可作为当前基准参考（**画风以 `seraphina.jpg` 的二次元赛璐璐圣洁奇幻风格为准**）：

| 资产类别 | 当前文件路径 | 说明 |
| :--- | :--- | :--- |
| 角色立绘 | `assets/characters/seraphina.jpg` | 塞拉菲娜（炽天使）3:4 立绘（当前画风基准） |
| 角色立绘 | `assets/characters/michael.jpg` | 米迦勒（裁决天使）3:4 立绘 |
| 角色立绘 | `assets/characters/raphael.jpg` | 拉斐尔（圣咏天使）3:4 立绘 |
| 战场地板 | `assets/maps/cathedral_floor.jpg` | 失落圣堂外苑 1:1 无缝平铺石板纹理 |
| 战场地板 | `assets/maps/blood_belfry_floor.jpg` | 血月钟楼回廊 1:1 无缝平铺石板纹理 |

---

## 四、需要小典补充的美术需求清单

目前战斗内的怪物、图标、道具大量使用了 Canvas 几何造型与系统 Emoji（如 `🪶 ⚡ 🔮 🛡️`），最需要你来补齐并统一视觉品质。**建议按 P0 → P1 → P2 优先级推进：**

### 【P0】图标全套替换（工作量小、上线质感提升最明显）
目前大厅、HUD 槽位、升级卡牌、圣痕、天赋均使用 Emoji 占位，需要替换为**透明底 PNG 图标（建议尺寸 `128×128` 或 `256×256`）**，建议放在 `assets/icons/`：

1. **基础武器（6 个）**：
   - `feather_blade.png`（圣光羽刃）
   - `thunder_lance.png`（裁决雷枪）
   - `holy_aura.png`（圣咏光环）
   - `star_orbit.png`（星辉圣环）
   - `prayer_orb.png`（祷告光球）
   - `sacred_cross.png`（圣洁十字）
2. **进化超武（6 个，建议带金色/炫光华丽边框或强特效感）**：
   - `seraph_storm.png`（炽天万羽斩）
   - `divine_judgement.png`（终焉天罚）
   - `eternal_sanctuary.png`（永恒圣域）
   - `celestial_orbit.png`（天穹星轨）
   - `astral_barrage.png`（圣灵星雨）
   - `judgement_boomerang.png`（审判回旋镖）
3. **被动圣物（6 个）**：
   - `wind_feather.png`（疾风之羽）
   - `thunder_seal.png`（雷霆圣印）
   - `life_chalice.png`（生命圣杯）
   - `holy_hourglass.png`（圣光沙漏）
   - `cherub_eye.png`（智天使之瞳）
   - `lucky_clover.png`（幸运四叶）
4. **圣痕图标（8 个）**：
   - 圣光壁垒、炽热印记、疾风契约、狂热圣咏、圣辉虹吸、启示之书、裁决回响、炽天贪欲（对应配置见 [js/data/stigmata.js](../js/data/stigmata.js)）。

---

### 【P1】战斗精灵图（角色、怪物、Boss、掉落物）
目前战斗画布内：玩家是圆形头像徽章 + 程序画翅膀，怪物是几何图形拼接。替换为**透明底 PNG 精灵**（单张静态图或 2~4 帧横向精灵表均可，程序可自动配合呼吸/倾斜动画），建议放在 `assets/enemies/` 与 `assets/characters/`：

1. **玩家战斗小人（3 名，建议 `128×128` 透明底 PNG，朝右或正面 Q 版/2D 精致小人）**：
   - `seraphina_sprite.png`、`michael_sprite.png`、`raphael_sprite.png`
2. **普通与机制魔物（6 种，建议 `96×96`~`128×128` 透明底 PNG）**（配置见 [js/data/enemies.js](../js/data/enemies.js)）：
   - `imp.png`（深渊小恶魔）
   - `bat.png`（暗影蝠群）
   - `hound.png`（暗影冲锋猎手）
   - `cultist.png`（猩红咏唱者）
   - `bomber.png`（深渊自爆魔）
   - `gargoyle.png`（堕落重甲卫士）
3. **精英与终局 Boss（建议 `256×256` 透明底 PNG，压迫感强）**：
   - `elite_fallen.png`（堕落使徒·精英）
   - `boss_abyss_lord.png`（深渊堕落领主 · 萨麦尔）
4. **场景互动与掉落物（建议 `64×64`~`128×128` 透明底 PNG）**：
   - 圣光烛台（可破坏物件）、圣辉宝箱（精英/Boss 掉落）、经验圣晶（蓝/紫/金三档）、圣羽掉落物。

---

### 【P2】立绘精修与扩充
1. **现有 3 名天使立绘精修 / 抠图透明化**：
   - 目前 3 张 `.jpg` 自带深蓝背景。如果能做成**透明底 PNG（`800×1066` 或 `900×1200`）**，在觉醒 Cut-in 特写、大厅浮空台和战报海报里的融合效果会更高级。
2. **新角色立绘预留（按总体规划书）**：
   - **加百列**（迅捷天使 · 疾风圣箭）
   - **路西菲尔**（堕落天使 · 深渊黑羽）
3. **大厅/弹窗氛围背景**：
   - 圣殿大厅主背景图（`1920×1080` 暗色低对比度，不抢立绘和 UI 焦点）。

---

## 五、目录规范与命名建议

请将新增资源统一放入 `assets/` 对应子目录（**文件名全部使用小写字母 + 下划线，避免中文文件名**，防止 Web 服务器或 Discuz 环境下路径编码出问题）：

```text
assets/
├── characters/    # 角色立绘 (seraphina.png 等) & 战斗小人 (*_sprite.png)
├── enemies/       # 怪物、精英与 Boss 透明底 PNG
├── icons/         # 武器、超武、圣物、圣痕、天赋图标 (128x128 PNG)
├── maps/          # 1:1 无缝平铺地板纹理
└── pickups/       # 宝箱、烛台、经验宝石、圣羽图标
```

> **提示**：你只需要把图片按约定命名放进对应文件夹并提交到 GitHub，程序侧直接改一下配置映射就能立刻接上；如果你想自己改立绘路径测试，只需修改 [js/data/characters.js](../js/data/characters.js) 中的 `portraitUrl` 字段即可。

---

## 六、GitHub 交接与协作流程

### 1. 首次初始化并推送至 GitHub（项目发起人操作）
当前项目目录尚未初始化 Git，在 `e:\google\天使幸存者` 下执行：

```powershell
git init
git add .
git commit -m "chore: 初始化《天使幸存者》核心玩法与基础视觉版本"
git branch -M main
git remote add origin <你的GitHub仓库地址，例如 https://github.com/你的用户名/angel-survivors.git>
git push -u origin main
```

### 2. 小典拉取与提交美术资源（推荐走分支）
```powershell
# 1. 克隆仓库
git clone <你的GitHub仓库地址>
cd angel-survivors

# 2. 拉取最新代码并切出美术分支
git checkout -b art/assets-update

# 3. 放入或替换 assets/ 下的图片资源后，本地起服务预览确认无误

# 4. 提交并推送到 GitHub
git add assets/
git commit -m "art: 补充武器图标与魔物精灵资源"
git push -u origin art/assets-update
```
然后在 GitHub 仓库页面发起 Pull Request（PR）合入 `main` 分支即可。

---

## 七、相关参考文档
- 总体游戏策划与 Discuz 联动规划：[docs/01-游戏总体规划.md](./01-游戏总体规划.md)
- 快速启动说明：[README.md](../README.md)
