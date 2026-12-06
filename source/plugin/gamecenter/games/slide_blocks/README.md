# 滑块消除 (`slide_blocks`)

适配 Discuz! X5 `gamecenter` 插件（原作者 Carinoasd，`(C) 2026 Carinoasd`）。纯原生 JS + PHP，零 npm/CDN 依赖，零数据库改动。

## 1. 部署到论坛

1. 将整个 `slide_blocks/` 目录复制到 `<站点根>/source/plugin/gamecenter/games/slide_blocks/`。
2. 登录 Discuz 后台 → **插件 → 游戏中心 → 游戏管理** → 点击 **重新扫描 games/ 文件夹**。
3. 管理员预览试玩无误后勾选「开放」并保存（积分按站内策略配置；本游戏完全由服务端下发的 `info.seed` 决定整盘生成，天然支持每日同盘）。

## 2. 服务端防作弊校验 (`verify.php`)

- 核心规则采用 **纯离散整数逻辑 + `Park–Miller` 伪随机数**，JS 与 PHP 逐字段 100% 一致。
- 结束时仅上传 `{ v: "1", score, actions }`，`verify.php` 在服务端完整重播整局并校验：
  - 所有滑块拖动/技能释放合法性（无越界、无穿墙、技能次数不超支）；
  - 本局必须已达终局状态（`status === 'over'`）；
  - 重播计算出的总分必须与提交分数完全一致；
  - 返回合理最短耗时 `minms`（防加速外挂）。
- 复现 JS ↔ 真实 PHP 8.3 对拍测试：
  ```powershell
  node tests/check.mjs
  ```
