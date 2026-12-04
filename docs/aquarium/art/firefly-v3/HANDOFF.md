# 萤光秘境：14 件完整布景候选

作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。2026-11-06。Issue #68 / Draft PR #69 的本地续作。

本轮回应主人「建筑类型有点重复」「4 个太少，增加普通装饰形成整套主题鱼缸」的反馈。保留已认可的林泉材质与画风，把目录扩为 **14 件独立装饰＋原背景**：5 件建筑/景观，9 件植物、地面和生活小摆件。

萤根小筑和苔轮水坊沿用原图；原来带屋顶的望楼、小亭移出主陈列，文件继续保留。新主景改用石桥、开放门庭和无房间的石木灯柱，整套只有两件屋舍类建筑。新目录与效果均为本轮美术候选，尚未获得主人对整套的最终反馈。

## 看图

- [整套主题鱼缸概念效果图](previews/firefly-complete-theme-context-v01.png)：1585×992，RGB，2,462,318 字节。
- [14 件浅底目录](qc/catalog-light-v01.png) · [14 件深底目录](qc/catalog-dark-v01.png)。目录同格展示，不代表实际摆放比例；效果图里普通小件按陈列比例缩小。
- [机器清单](manifest.json) · [文件检查明细](qc/asset-check.json)。每个 ID 对应一件完整独立素材，不靠拆分一簇花或数五块路石来凑数量。

## 5 件建筑与景观

| 名称 | 独立原图 | 用途与轮廓 |
| --- | --- | --- |
| 萤根小筑 | [PNG](../firefly-v2/mothers/building_glowroot_cottage-v01.png) | 居住主体，低宽屋舍；认可原图不变 |
| 苔轮水坊 | [PNG](../firefly-v2/mothers/building_mosswheel_mill-v01.png) | 作坊与完整水轮，保留原图 |
| 苔石拱桥 | [PNG](mothers/building_mossstone_bridge-v01.png) | 无屋顶交通景观，低矮横向，桥洞通透 |
| 古根门庭 | [PNG](mothers/building_root_archway-v01.png) | 无门板、无屋顶入口，细高开放拱形 |
| 萤籽引路柱 | [PNG](mothers/building_glowseed_beacon-v01.png) | 露天石木灯柱，无灯室、房门或屋顶 |

## 9 件普通装饰

| 名称 | 独立原图 | 陈列作用 |
| --- | --- | --- |
| 林泉蕨丛 | [PNG](mothers/plant_spring_fern-v01.png) | 低矮扇形叶片，柔化前景边角 |
| 铃花小簇 | [PNG](mothers/plant_lavender_bells-v01.png) | 稀疏淡紫铃花点色 |
| 碧带水草 | [PNG](mothers/plant_fineleaf_ribbon-v01.png) | 竖向飘带轮廓，形成水中感 |
| 曲苔石径 | [PNG](mothers/scape_moss_step_path-v01.png) | 五块石头组成一个可独立放置的路径单元 |
| 青苔叠石 | [PNG](mothers/scape_riverstone_cluster-v01.png) | 三石组构成一件小石景 |
| 蜜晶石簇 | [PNG](mothers/trinket_honeyquartz_cluster-v01.png) | 低饱和蜜色晶石小焦点 |
| 萤籽地灯 | [PNG](mothers/trinket_glowseed_lantern-v02.png) | 低矮暖光，区别于高灯柱 |
| 根木长凳 | [PNG](mothers/trinket_rootwood_bench-v01.png) | 无遮棚生活小物 |
| 叶形路牌 | [PNG](mothers/trinket_leafway_sign-v01.png) | 两块空白指向牌，不含文字 |

## 生成、修正与检查

全部图像使用内置 `image_gen.imagegen`；每种独立素材单独调用。新制 12 件、复用 2 件，地灯另做一次清理，共保存 13 张新母图输出（包含未采用 v01），最终选用仍为 14 个独立 ID。没有从效果图裁碎片作为素材。

完整提示词：[主景](PROMPTS-STRUCTURES.json)、[植物](PROMPTS-PLANTS.json)、[地面/晶石](PROMPTS-GROUND.json)、[生活小件](PROMPTS-PROPS.json)、[地灯清理](PROMPT-LANTERN-CLEANUP.json)、[整套合成](PROMPT-COMPOSITE.json)。项目内图像与对应工具输出逐字节相同，默认工具目录之外的 E 盘仓库已有完整可追溯文件。

地灯 v01 存在非透明白雾，包围盒触及画布上边与左右边，**未采用**。保留该文件追溯；工具清理后另存 v02，选用包围盒 `[274,190,1009,1084]`，白雾不再占据画布边界。未用程序涂像素、去背景或覆盖母图。

通过：14 张选用素材均可解码、RGBA、存在真实 alpha=0，尺寸/模式/字节/SHA256 与清单一致；alpha≥16 的可见像素均不触画布边；按浅底 `#f7f5ed` / 深底 `#183b53` 实际合成并目视目录，未见原查看器中的明显霓虹彩边或矩形底，桥洞/门庭等开放轮廓可见。选用 PNG 合计 **19,793,649 字节**。这些是文件检查和缩略合成目视，**不是 1:1 细微彩边或正式导出验收**。

原背景 SHA256 仍为 `3a03ea65936631d580dcbc651f1d8ca6b28a49ccf5e1d7141dc780f4cff51222`，认可小筑与保留水坊也按原哈希复核。没有重画或覆盖这些文件。

效果图输入为原背景、14 件目录参考、三张高细节主体（小筑/水坊/石桥），共五张图。它是**概念合成**，局部数量、光色、比例和地形由图像工具融合，不是十四件逐像素机械组装，不是游戏截图，也不作为新的运行背景。实际可装配成员以独立目录为准。

## 容量与商品边界

本工作分支 [aquarium_shop.php](../../../../source/plugin/gamecenter/lib/aquarium_shop.php) 的 `decor_slots_per_layer()` 仍返回 3，即总计 6 件。**14 是本轮美术目录规模，不是已经生效的摆放上限。**

按主人要求小步推进，现已拆成 [四组预设](PRESETS.md)：林泉小居 5 件、苔轮溪桥 6 件、林间歇脚 5 件、萤石静庭 5 件，每层均不超过 3 件，合计覆盖全部 14 件。分组数据在 [presets.json](presets.json)，保留免费预设、独立拥有、缺件跳过和自由混搭规则。本步只保存本地方案，层位与位置是摆放建议，尚未接入游戏菜单。

原有单买、套装购齐缺件优惠、各件独立拥有与跨主题混搭方向保留。没有确定新套装价格、门槛或折扣值，旧 25,000/20,000 候选报价不适用于这个新目录。没有修改运行配置、商店、存档或容量校验。

仍待：整套反馈、原图最终边缘/透明度处理、统一脚点与 WebP/128px 导出、可复现实际资产布局、手机/浏览器/游戏内加载、容量/所有权/单买/补齐/保存事务。新生物与缸框本轮未做；本轮只在原美术分支本地保存，不部署、不改正式玩家数据、不合并 main、不改小蓝目录。

## 复现文件与目录检查

在仓库根目录使用带 Pillow 的 Python：

```text
<python> tools/inspect_aquarium_theme_v3.py --font <absolute-local-CJK-font-path>
```

检查器只读取源图/清单，写 `qc/asset-check.json` 和两张不透明目录，不修改任何原图。浏览器仍未验证，没有重试或绕过此前被拒绝的本地入口。
