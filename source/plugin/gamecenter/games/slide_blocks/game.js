/**
 * 滑块消除 (slide_blocks) — Discuz! X5 gamecenter 完整前台脚本 v1.0.0
 * 原插件 (C) 2026 Carinoasd；零外部依赖，与 verify.php 纯整数离散逻辑逐字段一致。
 */
(function () {
/**
 * 滑块消除 (slide_blocks) — 纯整数确定性核心引擎 v1.0
 * 适配 Discuz! X5 gamecenter 平台规范（零外部依赖，可 1:1 逐比特对齐 PHP verify.php）
 *
 * 核心规则：
 * - 9×9 离散网格，彩块高度 1 格、宽度 1~4 格，6 种糖果色；
 * - 普通回合：左右拖动任意彩块（受同行障碍限制）→ 重力下落与多段 Combo 消行 → 全盘上移 1 行并底部生成新行 → 再次重力结算；
 * - 技能（上限 2/2，开局仅给 2 个单点消除；释放技能不触发升行）：
 *   1. single (单点消除)：移除任意 1 个彩块
 *   2. row    (消除一行)：清空任意含彩块的 1 行
 *   3. color  (清除同色)：清空场上所有与目标同色的彩块
 *   4. swap   (换位拖动)：无视阻挡自由拖放到棋盘任意可容纳空位
 * - 每完成 10 个普通回合自动充能 1 次（确定性随机补给未满技能）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SlideBlocksEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const COLS = 9;
  const ROWS = 9;
  const COLOR_COUNT = 6;
  const SKILL_MAX = 2;
  const SKILL_CHARGE_INTERVAL = 10;
  const INITIAL_ROWS = 2;
  const PERFECT_CLEAR_BONUS = 300;
  const SKILL_KEYS = ['single', 'row', 'color', 'swap'];

  // Park-Miller 确定性伪随机数（与 PHP 64 位整数逐比特一致）
  function normalizeSeed(seed) {
    let s = Math.trunc(Number(seed) || 1);
    s = ((s % 2147483646) + 2147483646) % 2147483646;
    return s + 1;
  }

  function nextRng(state) {
    // 48271 * 2147483646 < 2^53 (JS Number safe integer max is 9e15, 48271*2.14e9 = 1.036e14)
    state.rng = (state.rng * 48271) % 2147483647;
    return state.rng;
  }

  function randInt(state, maxExclusive) {
    if (maxExclusive <= 1) return 0;
    return nextRng(state) % maxExclusive;
  }

  function dailySeedFromDate(dateStr) {
    let h = 2166136261;
    const str = 'slide_blocks_daily_v1:' + String(dateStr);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return (h % 2147483646) + 1;
  }

  function cloneBlock(b) {
    return { id: b.id, row: b.row, col: b.col, width: b.width, color: b.color };
  }

  function buildGrid(blocks) {
    const grid = [];
    for (let r = 0; r < ROWS; r++) {
      grid.push([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    }
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      for (let c = b.col; c < b.col + b.width; c++) {
        grid[b.row][c] = b.id;
      }
    }
    return grid;
  }

  function findBlock(state, blockId) {
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].id === blockId) return state.blocks[i];
    }
    return null;
  }

  /**
   * 生成单行彩块（放置在指定 row），保证至少留有 1~3 个空位，绝不生成满行。
   */
  function generateRowBlocks(state, row, isInitial) {
    // 随回合略微收紧空位数量，保持前期清爽、后期有压迫感
    let gapCount;
    if (isInitial) {
      gapCount = 2 + randInt(state, 2); // 2~3 空位
    } else if (state.turn < 12) {
      gapCount = 2 + randInt(state, 2); // 2~3 空位
    } else if (state.turn < 30) {
      gapCount = 1 + randInt(state, 3); // 1~3 空位
    } else {
      gapCount = 1 + randInt(state, 2); // 1~2 空位
    }

    // 选出 gapCount 个不同空列
    const isGap = [false, false, false, false, false, false, false, false, false];
    let placedGaps = 0;
    while (placedGaps < gapCount) {
      const col = randInt(state, COLS);
      if (!isGap[col]) {
        isGap[col] = true;
        placedGaps++;
      }
    }

    const created = [];
    let col = 0;
    while (col < COLS) {
      if (isGap[col]) {
        col++;
        continue;
      }
      // 计算当前连续非空段长度
      let segLen = 0;
      while (col + segLen < COLS && !isGap[col + segLen]) {
        segLen++;
      }

      // 将连续段切分为 1~4 格宽彩块
      let offset = 0;
      while (offset < segLen) {
        const rem = segLen - offset;
        let w = 1;
        if (rem === 1) {
          w = 1;
        } else if (rem === 2) {
          // 约 65% 合成 2 格，35% 拆成 1 格
          w = randInt(state, 100) < 65 ? 2 : 1;
        } else if (rem === 3) {
          const r = randInt(state, 100);
          w = r < 45 ? 3 : (r < 80 ? 2 : 1);
        } else {
          const r = randInt(state, 100);
          w = r < 18 ? 4 : (r < 54 ? 3 : (r < 84 ? 2 : 1));
        }
        const color = randInt(state, COLOR_COUNT);
        const blk = {
          id: state.nextBlockId++,
          row: row,
          col: col + offset,
          width: w,
          color: color
        };
        created.push(blk);
        offset += w;
      }
      col += segLen;
    }

    return created;
  }

  /**
   * 计算普通模式下彩块在当前行可左右移动的合法列范围 [minCol, maxCol]。
   */
  function getSlideRange(state, blockId) {
    const b = findBlock(state, blockId);
    if (!b) return null;
    const grid = buildGrid(state.blocks);
    let minCol = b.col;
    while (minCol > 0 && grid[b.row][minCol - 1] === 0) {
      minCol--;
    }
    let maxCol = b.col;
    while (maxCol + b.width < COLS && grid[b.row][maxCol + b.width] === 0) {
      maxCol++;
    }
    return { minCol: minCol, maxCol: maxCol, row: b.row, width: b.width, curCol: b.col };
  }

  /**
   * 判断「换位拖动」技能下，将 blockId 放置到 (targetRow, targetCol) 是否合法。
   */
  function canPlaceFree(state, blockId, targetRow, targetCol) {
    const b = findBlock(state, blockId);
    if (!b) return false;
    if (targetRow < 0 || targetRow >= ROWS) return false;
    if (targetCol < 0 || targetCol + b.width > COLS) return false;
    if (targetRow === b.row && targetCol === b.col) return false;
    const grid = buildGrid(state.blocks);
    for (let c = targetCol; c < targetCol + b.width; c++) {
      const occ = grid[targetRow][c];
      if (occ !== 0 && occ !== b.id) return false;
    }
    return true;
  }

  /**
   * 执行单轮重力沉降，返回本次有移动的彩块列表。
   */
  function settleGravity(state) {
    const moves = [];
    const startRows = {};
    for (let i = 0; i < state.blocks.length; i++) {
      startRows[state.blocks[i].id] = state.blocks[i].row;
    }

    let movedAny = true;
    while (movedAny) {
      movedAny = false;
      // 自底向上排序，保证下方块先落到位
      state.blocks.sort(function (a, b) {
        if (b.row !== a.row) return b.row - a.row;
        return a.col - b.col;
      });
      const grid = buildGrid(state.blocks);
      for (let i = 0; i < state.blocks.length; i++) {
        const b = state.blocks[i];
        let r = b.row;
        while (r + 1 < ROWS) {
          let free = true;
          for (let c = b.col; c < b.col + b.width; c++) {
            if (grid[r + 1][c] !== 0) {
              free = false;
              break;
            }
          }
          if (!free) break;
          // 更新占位并下移 1 行
          for (let c = b.col; c < b.col + b.width; c++) {
            grid[r][c] = 0;
            grid[r + 1][c] = b.id;
          }
          r++;
          movedAny = true;
        }
        b.row = r;
      }
    }

    for (let i = 0; i < state.blocks.length; i++) {
      const b = state.blocks[i];
      if (b.row !== startRows[b.id]) {
        moves.push({
          id: b.id,
          fromRow: startRows[b.id],
          toRow: b.row,
          col: b.col,
          width: b.width
        });
      }
    }
    return moves;
  }

  /**
   * 查找当前所有被完全填满的行索引（升序）。
   */
  function findFullRows(blocks) {
    const counts = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < blocks.length; i++) {
      counts[blocks[i].row] += blocks[i].width;
    }
    const full = [];
    for (let r = 0; r < ROWS; r++) {
      if (counts[r] === COLS) full.push(r);
    }
    return full;
  }

  /**
   * 循环执行「重力下落 → 满行消除 → 再次下落」直到棋盘稳定。
   */
  function resolveCascade(state, events, initialCombo) {
    let combo = initialCombo || 0;
    let totalClearedRows = 0;

    while (true) {
      const drops = settleGravity(state);
      if (drops.length > 0) {
        events.push({ type: 'drop', moves: drops });
      }

      const fullRows = findFullRows(state.blocks);
      if (fullRows.length === 0) break;

      combo++;
      totalClearedRows += fullRows.length;
      if (combo > state.maxCombo) state.maxCombo = combo;

      const fullSet = {};
      for (let i = 0; i < fullRows.length; i++) fullSet[fullRows[i]] = true;

      const clearedBlocks = [];
      const keptBlocks = [];
      for (let i = 0; i < state.blocks.length; i++) {
        const b = state.blocks[i];
        if (fullSet[b.row]) {
          clearedBlocks.push(cloneBlock(b));
        } else {
          keptBlocks.push(b);
        }
      }
      state.blocks = keptBlocks;
      state.totalLinesCleared += fullRows.length;

      // 计分：单行 100，同步多行每多 1 行额外 +50，再乘以 Combo 倍率
      const basePts = fullRows.length * 100 + (fullRows.length - 1) * 50;
      const pts = basePts * combo;
      state.score += pts;

      events.push({
        type: 'clear',
        rows: fullRows,
        blocks: clearedBlocks,
        combo: combo,
        points: pts
      });

      // 全清额外奖励
      if (state.blocks.length === 0) {
        state.score += PERFECT_CLEAR_BONUS;
        events.push({
          type: 'perfect_clear',
          points: PERFECT_CLEAR_BONUS
        });
      }
    }

    return { combo: combo, totalClearedRows: totalClearedRows };
  }

  /**
   * 推进技能充能倒计时；归零时确定性随机给未满技能 +1。
   */
  function tickSkillRecharge(state, events) {
    state.skillCountdown--;
    if (state.skillCountdown <= 0) {
      state.skillCountdown = SKILL_CHARGE_INTERVAL;
      const available = [];
      for (let i = 0; i < SKILL_KEYS.length; i++) {
        const k = SKILL_KEYS[i];
        if (state.skills[k] < SKILL_MAX) available.push(k);
      }
      if (available.length > 0) {
        const picked = available[randInt(state, available.length)];
        state.skills[picked]++;
        events.push({ type: 'skill_gain', skill: picked, count: state.skills[picked] });
      }
    }
  }

  /**
   * 普通回合结束后的升行与新行生成；若顶行有块被顶出则游戏结束。
   */
  function riseAndSpawn(state, events, currentCombo) {
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].row === 0) {
        state.status = 'over';
        events.push({ type: 'game_over', reason: 'overflow' });
        return;
      }
    }

    for (let i = 0; i < state.blocks.length; i++) {
      state.blocks[i].row--;
    }

    const newRow = generateRowBlocks(state, ROWS - 1, false);
    for (let i = 0; i < newRow.length; i++) {
      state.blocks.push(newRow[i]);
    }

    events.push({
      type: 'rise',
      newBlocks: newRow.map(cloneBlock)
    });

    // 升行后若上方彩块落在底部新行的空位上，自然触发下落与连锁
    resolveCascade(state, events, currentCombo);
  }

  /**
   * 创建新游戏状态（完全由 seed 决定）。
   */
  function createGame(seed) {
    const normSeed = normalizeSeed(seed);
    const state = {
      seed: normSeed,
      rng: normSeed,
      nextBlockId: 1,
      turn: 0,
      score: 0,
      totalLinesCleared: 0,
      maxCombo: 0,
      status: 'playing', // 'playing' | 'over'
      skills: {
        single: 2, // 开局只给两个单块消除技能
        row: 0,
        color: 0,
        swap: 0
      },
      skillCountdown: SKILL_CHARGE_INTERVAL,
      blocks: [],
      actionLog: []
    };

    // 开局底部生成 INITIAL_ROWS 行，并沉降稳固（不计入初始分数）
    for (let r = ROWS - INITIAL_ROWS; r < ROWS; r++) {
      const rowBlocks = generateRowBlocks(state, r, true);
      for (let i = 0; i < rowBlocks.length; i++) {
        state.blocks.push(rowBlocks[i]);
      }
    }
    settleGravity(state);

    // 极小概率沉降后恰好凑成满行时，直接重抽最后一行或清除不计分以保证干净开局
    let guard = 0;
    while (findFullRows(state.blocks).length > 0 && guard < 10) {
      guard++;
      const fullRows = findFullRows(state.blocks);
      const fullSet = {};
      for (let i = 0; i < fullRows.length; i++) fullSet[fullRows[i]] = true;
      state.blocks = state.blocks.filter(function (b) { return !fullSet[b.row]; });
      settleGravity(state);
    }

    return state;
  }

  /**
   * 动作 1：普通左右拖动（消耗 1 回合，触发升行与技能充能）。
   */
  function slideBlock(state, blockId, targetCol) {
    if (state.status !== 'playing') return { ok: false, reason: '游戏已结束', events: [] };
    const id = Math.trunc(Number(blockId));
    const col = Math.trunc(Number(targetCol));
    const range = getSlideRange(state, id);
    if (!range) return { ok: false, reason: '未找到目标彩块', events: [] };
    if (col < range.minCol || col > range.maxCol) {
      return { ok: false, reason: '目标位置被阻挡或越界', events: [] };
    }
    if (col === range.curCol) {
      return { ok: false, reason: '彩块位置未变化', events: [] };
    }

    const b = findBlock(state, id);
    const fromCol = b.col;
    b.col = col;

    const events = [];
    events.push({ type: 'slide', blockId: id, row: b.row, fromCol: fromCol, toCol: col });

    const res = resolveCascade(state, events, 0);
    state.turn++;
    tickSkillRecharge(state, events);
    riseAndSpawn(state, events, res.combo);

    state.actionLog.push({ t: 'm', id: id, c: col });
    return { ok: true, events: events };
  }

  /**
   * 动作 2：技能「单点消除」（不触发升行）。
   */
  function useSkillSingle(state, blockId) {
    if (state.status !== 'playing') return { ok: false, reason: '游戏已结束', events: [] };
    if (state.skills.single <= 0) return { ok: false, reason: '单点消除次数不足', events: [] };
    const id = Math.trunc(Number(blockId));
    const b = findBlock(state, id);
    if (!b) return { ok: false, reason: '未找到目标彩块', events: [] };

    state.skills.single--;
    const removed = cloneBlock(b);
    state.blocks = state.blocks.filter(function (item) { return item.id !== id; });

    const events = [];
    events.push({ type: 'skill_single', block: removed });
    resolveCascade(state, events, 0);

    state.actionLog.push({ t: 's1', id: id });
    return { ok: true, events: events };
  }

  /**
   * 动作 3：技能「消除一行」（不触发升行）。
   */
  function useSkillRow(state, targetRow) {
    if (state.status !== 'playing') return { ok: false, reason: '游戏已结束', events: [] };
    if (state.skills.row <= 0) return { ok: false, reason: '消除一行次数不足', events: [] };
    const row = Math.trunc(Number(targetRow));
    if (row < 0 || row >= ROWS) return { ok: false, reason: '行号越界', events: [] };

    const removed = [];
    const kept = [];
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].row === row) removed.push(cloneBlock(state.blocks[i]));
      else kept.push(state.blocks[i]);
    }
    if (removed.length === 0) return { ok: false, reason: '该行没有彩块', events: [] };

    state.skills.row--;
    state.blocks = kept;
    state.totalLinesCleared += 1;
    const pts = 100;
    state.score += pts;

    const events = [];
    events.push({ type: 'skill_row', row: row, blocks: removed, points: pts });

    if (state.blocks.length === 0) {
      state.score += PERFECT_CLEAR_BONUS;
      events.push({ type: 'perfect_clear', points: PERFECT_CLEAR_BONUS });
    }
    resolveCascade(state, events, 1);

    state.actionLog.push({ t: 's2', r: row });
    return { ok: true, events: events };
  }

  /**
   * 动作 4：技能「清除同色」（不触发升行）。
   */
  function useSkillColor(state, blockId) {
    if (state.status !== 'playing') return { ok: false, reason: '游戏已结束', events: [] };
    if (state.skills.color <= 0) return { ok: false, reason: '清除同色次数不足', events: [] };
    const id = Math.trunc(Number(blockId));
    const target = findBlock(state, id);
    if (!target) return { ok: false, reason: '未找到目标彩块', events: [] };

    const targetColor = target.color;
    const removed = [];
    const kept = [];
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].color === targetColor) removed.push(cloneBlock(state.blocks[i]));
      else kept.push(state.blocks[i]);
    }

    state.skills.color--;
    state.blocks = kept;

    // 清除同色给予适量基础分（每格 10 分）
    let cellCount = 0;
    for (let i = 0; i < removed.length; i++) cellCount += removed[i].width;
    const pts = cellCount * 10;
    state.score += pts;

    const events = [];
    events.push({ type: 'skill_color', color: targetColor, blocks: removed, points: pts });

    if (state.blocks.length === 0) {
      state.score += PERFECT_CLEAR_BONUS;
      events.push({ type: 'perfect_clear', points: PERFECT_CLEAR_BONUS });
    }
    resolveCascade(state, events, 0);

    state.actionLog.push({ t: 's3', id: id });
    return { ok: true, events: events };
  }

  /**
   * 动作 5：技能「换位拖动」（自由拖放到任意空位，不触发升行）。
   */
  function useSkillSwap(state, blockId, targetRow, targetCol) {
    if (state.status !== 'playing') return { ok: false, reason: '游戏已结束', events: [] };
    if (state.skills.swap <= 0) return { ok: false, reason: '换位拖动次数不足', events: [] };
    const id = Math.trunc(Number(blockId));
    const r = Math.trunc(Number(targetRow));
    const c = Math.trunc(Number(targetCol));
    if (!canPlaceFree(state, id, r, c)) {
      return { ok: false, reason: '目标空位无法容纳该彩块', events: [] };
    }

    const b = findBlock(state, id);
    const fromRow = b.row;
    const fromCol = b.col;
    state.skills.swap--;
    b.row = r;
    b.col = c;

    const events = [];
    events.push({
      type: 'skill_swap',
      blockId: id,
      fromRow: fromRow,
      fromCol: fromCol,
      toRow: r,
      toCol: c
    });
    resolveCascade(state, events, 0);

    state.actionLog.push({ t: 's4', id: id, r: r, c: c });
    return { ok: true, events: events };
  }

  function encodeActions(log) {
    const parts = [];
    for (let i = 0; i < log.length; i++) {
      const a = log[i];
      if (a.t === 'm') parts.push('m:' + a.id + ':' + a.c);
      else if (a.t === 's1') parts.push('s1:' + a.id);
      else if (a.t === 's2') parts.push('s2:' + a.r);
      else if (a.t === 's3') parts.push('s3:' + a.id);
      else if (a.t === 's4') parts.push('s4:' + a.id + ':' + a.r + ':' + a.c);
    }
    return parts.join(',');
  }

  function decodeActions(encoded) {
    if (!encoded) return [];
    const raw = String(encoded).split(',');
    const list = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i].split(':');
      if (p[0] === 'm' && p.length === 3) {
        list.push({ t: 'm', id: parseInt(p[1], 10), c: parseInt(p[2], 10) });
      } else if (p[0] === 's1' && p.length === 2) {
        list.push({ t: 's1', id: parseInt(p[1], 10) });
      } else if (p[0] === 's2' && p.length === 2) {
        list.push({ t: 's2', r: parseInt(p[1], 10) });
      } else if (p[0] === 's3' && p.length === 2) {
        list.push({ t: 's3', id: parseInt(p[1], 10) });
      } else if (p[0] === 's4' && p.length === 4) {
        list.push({ t: 's4', id: parseInt(p[1], 10), r: parseInt(p[2], 10), c: parseInt(p[3], 10) });
      } else {
        return null;
      }
    }
    return list;
  }

  function replayGame(seed, encoded) {
    const actions = decodeActions(encoded);
    if (actions === null) return { ok: false, reason: '操作日志格式错误', state: null };
    const st = createGame(seed);
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      let res;
      if (a.t === 'm') res = slideBlock(st, a.id, a.c);
      else if (a.t === 's1') res = useSkillSingle(st, a.id);
      else if (a.t === 's2') res = useSkillRow(st, a.r);
      else if (a.t === 's3') res = useSkillColor(st, a.id);
      else if (a.t === 's4') res = useSkillSwap(st, a.id, a.r, a.c);
      else return { ok: false, reason: '未知动作类型', state: st };
      if (!res.ok) return { ok: false, reason: '第 ' + (i + 1) + ' 步非法：' + res.reason, state: st };
    }
    return { ok: true, state: st };
  }

  function hasDangerRow(state) {
    for (let i = 0; i < state.blocks.length; i++) {
      if (state.blocks[i].row <= 1) return true;
    }
    return false;
  }

  function scoreRank(score) {
    if (score >= 8000) return '秩序宗师';
    if (score >= 4500) return '流光巧匠';
    if (score >= 2000) return '清盘能手';
    if (score >= 800) return '渐入佳境';
    return '初试锋芒';
  }

  return {
    COLS: COLS,
    ROWS: ROWS,
    COLOR_COUNT: COLOR_COUNT,
    SKILL_MAX: SKILL_MAX,
    SKILL_CHARGE_INTERVAL: SKILL_CHARGE_INTERVAL,
    SKILL_KEYS: SKILL_KEYS,
    dailySeedFromDate: dailySeedFromDate,
    createGame: createGame,
    getSlideRange: getSlideRange,
    canPlaceFree: canPlaceFree,
    hasDangerRow: hasDangerRow,
    slideBlock: slideBlock,
    useSkillSingle: useSkillSingle,
    useSkillRow: useSkillRow,
    useSkillColor: useSkillColor,
    useSkillSwap: useSkillSwap,
    encodeActions: encodeActions,
    decodeActions: decodeActions,
    replayGame: replayGame,
    scoreRank: scoreRank
  };
});

  window.__SlideBlocksCore = window.SlideBlocksEngine;
})();
/**
 * 滑块消除 (slide_blocks) — Discuz! X5 gamecenter 前台适配层
 * 依赖同作用域的引擎工厂（由 build-all.mjs 与 engine.js 合并为单文件 game.js，零额外请求）。
 */
(function () {
  'use strict';
  var E = window.__SlideBlocksCore;
  if (!E || !window.GameCenter) return;

  var BLOCK_PALETTE = [
    '#ffd84d', // c0 暖柠黄
    '#96e646', // c1 青苹果绿
    '#76edd0', // c2 冰薄荷青
    '#5ebcff', // c3 晴空天蓝
    '#cc7ff9', // c4 香芋淡紫
    '#edf3fc'  // c5 珍珠白
  ];

  // ---------- Web Audio 纯合成音效 ----------
  var SCALE_HZ = [
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00
  ];
  var audioCtx = null;
  var soundOn = true;
  try { soundOn = window.localStorage.getItem('gcm_sound') !== '0'; } catch (e) {}

  function ensureAudio() {
    if (!soundOn) return null;
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { audioCtx = new AC(); } catch (e) {} }
    }
    if (audioCtx && audioCtx.state === 'suspended' && audioCtx.resume) {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function tone(freq, dur, type, vol, delay, slideTo) {
    var ac = ensureAudio();
    if (!ac) return;
    var t0 = ac.currentTime + (delay || 0);
    var osc, g;
    try {
      osc = ac.createOscillator();
      g = ac.createGain();
    } catch (e) { return; }
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.10, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  var Sfx = {
    grab: function () { tone(360, 0.055, 'triangle', 0.07, 0, 480); },
    slideTick: function () { tone(580, 0.032, 'sine', 0.04, 0, 660); },
    land: function (maxDist) {
      var f = Math.max(150, 230 - (maxDist || 1) * 14);
      tone(f, 0.08, 'triangle', 0.09, 0, f * 0.65);
    },
    clear: function (combo, rowCount) {
      var idx = Math.min(SCALE_HZ.length - 3, Math.max(0, (combo - 1) * 2));
      var notes = [SCALE_HZ[idx], SCALE_HZ[idx + 1], SCALE_HZ[idx + 2]];
      if (rowCount > 1) notes.push(SCALE_HZ[Math.min(SCALE_HZ.length - 1, idx + 4)]);
      notes.forEach(function (hz, i) {
        tone(hz, 0.24, 'triangle', 0.11, i * 0.036);
        tone(hz * 2, 0.14, 'sine', 0.04, i * 0.036 + 0.008);
      });
    },
    perfectClear: function () {
      [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach(function (hz, i) {
        tone(hz, 0.34, 'triangle', 0.11, i * 0.045);
      });
    },
    skillArm: function () { tone(740, 0.08, 'sine', 0.06, 0, 920); },
    skillSingle: function () {
      tone(680, 0.12, 'triangle', 0.11, 0, 1120);
      tone(980, 0.16, 'sine', 0.08, 0.03, 1480);
    },
    skillRow: function () {
      tone(320, 0.22, 'triangle', 0.12, 0, 960);
      tone(640, 0.24, 'sine', 0.09, 0.04, 1320);
    },
    skillColor: function () {
      [587.33, 783.99, 987.77, 1318.51].forEach(function (hz, i) {
        tone(hz, 0.22, 'sine', 0.09, i * 0.032, hz * 1.08);
      });
    },
    skillSwap: function () {
      tone(440, 0.13, 'sine', 0.09, 0, 740);
      tone(740, 0.14, 'triangle', 0.07, 0.04, 587);
    },
    skillGain: function () {
      tone(659.25, 0.18, 'triangle', 0.09, 0);
      tone(987.77, 0.24, 'triangle', 0.10, 0.07);
    },
    rise: function () { tone(210, 0.10, 'sine', 0.045, 0, 290); },
    gameOver: function () {
      [440, 392, 349.23, 293.66].forEach(function (hz, i) {
        tone(hz, 0.28, 'triangle', 0.09, i * 0.10);
      });
    }
  };

  var LOGO_SVG =
    '<svg width="38" height="38" viewBox="0 0 40 40" fill="none">' +
      '<defs>' +
        '<linearGradient id="gcsbLogoBg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#e3f1ff"/><stop offset="52%" stop-color="#ede6ff"/><stop offset="100%" stop-color="#dcfbf1"/></linearGradient>' +
        '<linearGradient id="gcsbSky" x1="6" y1="8" x2="6" y2="16" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#9be0ff"/><stop offset="100%" stop-color="#3c9ef0"/></linearGradient>' +
        '<linearGradient id="gcsbYel" x1="25" y1="8" x2="25" y2="16" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#fff08a"/><stop offset="100%" stop-color="#f2b924"/></linearGradient>' +
        '<linearGradient id="gcsbMint" x1="6" y1="17" x2="6" y2="25" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#c4ffeb"/><stop offset="100%" stop-color="#56d8b0"/></linearGradient>' +
        '<linearGradient id="gcsbPur" x1="17" y1="26" x2="17" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#ebb2ff"/><stop offset="100%" stop-color="#ab52ea"/></linearGradient>' +
        '<linearGradient id="gcsbLime" x1="6" y1="26" x2="6" y2="34" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#c2f879"/><stop offset="100%" stop-color="#74ce28"/></linearGradient>' +
        '<linearGradient id="gcsbBeam" x1="3" y1="21" x2="37" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="35%" stop-color="#fff" stop-opacity="0.92"/><stop offset="65%" stop-color="#a8ecff" stop-opacity="0.88"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '</defs>' +
      '<rect width="40" height="40" rx="11" fill="url(#gcsbLogoBg)"/>' +
      '<rect x="6" y="8" width="17" height="7.5" rx="2.6" fill="#1e74bc"/><rect x="6" y="7" width="17" height="7.2" rx="2.6" fill="url(#gcsbSky)"/><rect x="8" y="8.2" width="13" height="1.8" rx="0.9" fill="#fff" fill-opacity="0.65"/>' +
      '<rect x="25.5" y="8" width="8.5" height="7.5" rx="2.6" fill="#c78d10"/><rect x="25.5" y="7" width="8.5" height="7.2" rx="2.6" fill="url(#gcsbYel)"/><rect x="27.2" y="8.2" width="5" height="1.8" rx="0.9" fill="#fff" fill-opacity="0.65"/>' +
      '<rect x="6" y="17.5" width="14" height="7.2" rx="2.6" fill="#2fa986"/><rect x="6" y="16.5" width="14" height="7" rx="2.6" fill="url(#gcsbMint)"/>' +
      '<rect x="22" y="17.5" width="12" height="7.2" rx="2.6" fill="#9eb0ca"/><rect x="22" y="16.5" width="12" height="7" rx="2.6" fill="#f7faff" stroke="#b6c6de" stroke-width="0.7"/>' +
      '<rect x="2" y="18.6" width="36" height="3.2" rx="1.6" fill="url(#gcsbBeam)"/>' +
      '<rect x="6" y="27" width="9" height="7.4" rx="2.6" fill="#4f9e15"/><rect x="6" y="26" width="9" height="7.1" rx="2.6" fill="url(#gcsbLime)"/><rect x="7.6" y="27.2" width="5.8" height="1.6" rx="0.8" fill="#fff" fill-opacity="0.62"/>' +
      '<rect x="17" y="27" width="17" height="7.4" rx="2.6" fill="#7f31b8"/><rect x="17" y="26" width="17" height="7.1" rx="2.6" fill="url(#gcsbPur)"/><rect x="19" y="27.2" width="13" height="1.6" rx="0.8" fill="#fff" fill-opacity="0.62"/>' +
      '<path d="M32 15.2l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="#fff"/>' +
      '<circle cx="9" cy="20" r="1.2" fill="#fff" fill-opacity="0.9"/>' +
    '</svg>';

  var SKILL_ICONS = {
    single:
      '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="7.5" y="7.5" width="9" height="9" rx="2.6" fill="currentColor" fill-opacity="0.22"/>' +
        '<path d="M4 8.2V6.2A2.2 2.2 0 0 1 6.2 4h2"/><path d="M15.8 4h2A2.2 2.2 0 0 1 20 6.2v2"/>' +
        '<path d="M20 15.8v2A2.2 2.2 0 0 1 17.8 20h-2"/><path d="M8.2 20h-2A2.2 2.2 0 0 1 4 17.8v-2"/>' +
        '<path d="M12 9.4l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z" fill="currentColor" stroke="none"/>' +
      '</svg>',
    row:
      '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="3.2" y="8.5" width="5.2" height="7" rx="1.8" fill="currentColor" fill-opacity="0.22"/>' +
        '<rect x="10.2" y="8.5" width="6.2" height="7" rx="1.8" fill="currentColor" fill-opacity="0.22"/>' +
        '<path d="M2.5 12h17.5"/><path d="M16.8 8.6L20.5 12l-3.7 3.4"/>' +
        '<path d="M8 5l.5 1.3L9.8 6.8l-1.3.5L8 8.6l-.5-1.3-1.3-.5 1.3-.5z" fill="currentColor" stroke="none"/>' +
      '</svg>',
    color:
      '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="3.5" y="4" width="6.8" height="6.8" rx="2.2" fill="currentColor" fill-opacity="0.24"/>' +
        '<rect x="13.7" y="13.2" width="6.8" height="6.8" rx="2.2" fill="currentColor" fill-opacity="0.24"/>' +
        '<rect x="14.5" y="4.8" width="5" height="5" rx="1.6" fill="currentColor" fill-opacity="0.14"/>' +
        '<path d="M10.5 9.2c1.4 1 2.2 2 3 3.6" stroke-dasharray="1.5 2.2"/>' +
        '<path d="M7.2 14.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9z" fill="currentColor" stroke="none"/>' +
      '</svg>',
    swap:
      '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' +
        '<rect x="8.5" y="8.5" width="7" height="7" rx="2.2" fill="currentColor" fill-opacity="0.24"/>' +
        '<path d="M12 3.2v3.1M10 5.1L12 3.2l2 1.9"/><path d="M12 20.8v-3.1M10 18.9l2 1.9 2-1.9"/>' +
        '<path d="M3.2 12h3.1M5.1 10L3.2 12l1.9 2"/><path d="M20.8 12h-3.1M18.9 10l1.9 2-1.9 2"/>' +
      '</svg>'
  };

  var SKILL_META = [
    { key: 'single', name: '单点消除', tip: '点击移除任意单个彩块（不触发升行）' },
    { key: 'row', name: '消除一行', tip: '清空任意含彩块的整行（不触发升行）' },
    { key: 'color', name: '清除同色', tip: '点击彩块清除场上所有同色彩块（不触发升行）' },
    { key: 'swap', name: '换位拖动', tip: '无视阻挡将彩块自由拖放到任意空位（不触发升行）' }
  ];

  var SKILL_HINTS = {
    single: '点击任意 1 个彩块即可移除',
    row: '点击棋盘上任意含彩块的一行清空',
    color: '点击任意彩块，清除场上全部同色块',
    swap: '按住任意彩块自由拖放到任意空位'
  };

  GameCenter.register('slide_blocks', function (stage, api) {
    var root = document.createElement('div');
    root.className = 'gcsb';

    var skillsHtml = SKILL_META.map(function (sk) {
      return (
        '<button type="button" class="gcsb-sk-btn" data-skill="' + sk.key + '" title="' + sk.tip + '">' +
          '<span class="gcsb-sk-ico">' + SKILL_ICONS[sk.key] + '</span>' +
          '<span class="gcsb-sk-name">' + sk.name + '</span>' +
          '<span class="gcsb-sk-row">' +
            '<span class="gcsb-pips"><i class="gcsb-pip"></i><i class="gcsb-pip"></i></span>' +
            '<span class="gcsb-sk-cnt" data-cnt="' + sk.key + '">0/2</span>' +
          '</span>' +
        '</button>'
      );
    }).join('');

    root.innerHTML =
      '<div class="gcsb-head">' +
        '<div class="gcsb-brand">' +
          '<div class="gcsb-emblem" aria-hidden="true">' + LOGO_SVG + '</div>' +
          '<div class="gcsb-title-wrap">' +
            '<span class="gcsb-title">滑块消除</span>' +
            '<span class="gcsb-pill-status" data-el="statusPill">准备开局</span>' +
          '</div>' +
        '</div>' +
        '<div class="gcsb-actions">' +
          '<button type="button" class="gcsb-btn" data-act="sound">' +
            '<span class="gcsb-sound-dot"></span><span data-el="soundLabel">音效 开</span>' +
          '</button>' +
          '<button type="button" class="gcsb-btn primary" data-act="start">开始游戏</button>' +
        '</div>' +
      '</div>' +
      '<div class="gcsb-shell">' +
        '<div class="gcsb-board-wrap" data-el="boardWrap">' +
          '<div class="gcsb-stage" data-el="boardStage">' +
            '<div class="gcsb-limit-line" aria-hidden="true"></div>' +
            '<div class="gcsb-grid" data-el="gridBg"></div>' +
            '<div class="gcsb-rows" data-el="rowHighlights"></div>' +
            '<div class="gcsb-ghost" data-el="ghostBox"></div>' +
            '<div class="gcsb-blocks" data-el="blocksLayer"></div>' +
            '<canvas class="gcsb-vfx" data-el="vfxCanvas"></canvas>' +
            '<div class="gcsb-fx" data-el="fxLayer"></div>' +
            '<div class="gcsb-cover" data-el="cover">' +
              '<div class="gcsb-cover-card">' +
                '<h3 data-el="coverTitle">滑块消除</h3>' +
                '<div class="gcsb-cover-score" data-el="coverScore" hidden>0</div>' +
                '<p data-el="coverDesc">左右拖动彩块填满整行即可消除并触发连锁高分！巧用四大消除技能（不触发升行）清理空间，冲击排行榜！</p>' +
                '<span class="gcsb-cover-rank" data-el="coverRank" hidden>评价：初试锋芒</span>' +
                '<button type="button" class="gcsb-cover-btn" data-act="coverBtn">开始游戏</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<aside class="gcsb-panel">' +
          '<section class="gcsb-crest">' +
            '<div class="gcsb-score-top">' +
              '<span class="gcsb-score-label">当前积分</span>' +
              '<span class="gcsb-rank-chip" data-el="valRank">初试锋芒</span>' +
            '</div>' +
            '<div class="gcsb-score-num" data-el="valScore">0</div>' +
            '<div class="gcsb-metrics">' +
              '<div class="gcsb-metric"><span class="gcsb-m-label">回合</span><b class="gcsb-m-val" data-el="valTurn">0</b></div>' +
              '<div class="gcsb-metric"><span class="gcsb-m-label">消行</span><b class="gcsb-m-val" data-el="valLines">0</b></div>' +
              '<div class="gcsb-metric"><span class="gcsb-m-label">连击</span><b class="gcsb-m-val"><span data-el="valCombo">0</span><span class="gcsb-m-unit">×</span></b></div>' +
            '</div>' +
          '</section>' +
          '<section class="gcsb-skills-sec">' +
            '<div class="gcsb-sec-title">消除技能</div>' +
            '<div class="gcsb-hint" data-el="skillHint">' +
              '<span class="gcsb-hint-txt" data-el="skillHintText">左右拖动彩块，填满整行即可消除</span>' +
              '<button type="button" class="gcsb-cancel" data-act="cancelSkill">取消</button>' +
            '</div>' +
            '<div class="gcsb-skills">' + skillsHtml + '</div>' +
          '</section>' +
          '<section class="gcsb-recharge">' +
            '<div class="gcsb-rech-head"><span>技能充能</span><span data-el="rechargeTxt">还需 <b>10</b> 回合</span></div>' +
            '<div class="gcsb-segs" data-el="rechargeSegs"></div>' +
          '</section>' +
        '</aside>' +
      '</div>';

    stage.appendChild(root);

    function q(sel) { return root.querySelector(sel); }
    var boardWrap = q('[data-el="boardWrap"]');
    var boardStage = q('[data-el="boardStage"]');
    var gridBg = q('[data-el="gridBg"]');
    var rowHighlights = q('[data-el="rowHighlights"]');
    var ghostBox = q('[data-el="ghostBox"]');
    var blocksLayer = q('[data-el="blocksLayer"]');
    var vfxCanvas = q('[data-el="vfxCanvas"]');
    var vfxCtx = vfxCanvas.getContext('2d');
    var fxLayer = q('[data-el="fxLayer"]');

    var coverEl = q('[data-el="cover"]');
    var coverTitle = q('[data-el="coverTitle"]');
    var coverScore = q('[data-el="coverScore"]');
    var coverDesc = q('[data-el="coverDesc"]');
    var coverRank = q('[data-el="coverRank"]');
    var coverBtn = q('[data-act="coverBtn"]');

    var statusPill = q('[data-el="statusPill"]');
    var startBtn = q('[data-act="start"]');
    var soundBtn = q('[data-act="sound"]');
    var soundLabel = q('[data-el="soundLabel"]');
    var valScore = q('[data-el="valScore"]');
    var valRank = q('[data-el="valRank"]');
    var valTurn = q('[data-el="valTurn"]');
    var valLines = q('[data-el="valLines"]');
    var valCombo = q('[data-el="valCombo"]');
    var skillHint = q('[data-el="skillHint"]');
    var skillHintText = q('[data-el="skillHintText"]');
    var cancelSkillBtn = q('[data-act="cancelSkill"]');
    var rechargeTxt = q('[data-el="rechargeTxt"]');
    var rechargeSegs = q('[data-el="rechargeSegs"]');
    var skillButtons = Array.prototype.slice.call(root.querySelectorAll('.gcsb-sk-btn'));

    var info = null;
    var state = E.createGame(20261202);
    var phase = 'ready'; // 'ready' | 'starting' | 'playing' | 'submitting' | 'done'
    var busy = false;
    var armedSkill = null;
    var blockEls = new Map();
    var dragCtx = null;

    var shownScore = 0;
    var scoreRaf = 0;
    function animateScoreTo(target) {
      if (shownScore === target) {
        valScore.textContent = target.toLocaleString();
        return;
      }
      if (scoreRaf) cancelAnimationFrame(scoreRaf);
      function step() {
        var diff = target - shownScore;
        if (Math.abs(diff) <= 3) {
          shownScore = target;
          valScore.textContent = shownScore.toLocaleString();
          scoreRaf = 0;
          return;
        }
        shownScore += Math.ceil(diff * 0.24);
        valScore.textContent = shownScore.toLocaleString();
        scoreRaf = requestAnimationFrame(step);
      }
      scoreRaf = requestAnimationFrame(step);
    }

    // ---------- Canvas VFX ----------
    var vfxParticles = [];
    var vfxBeams = [];
    var vfxRings = [];
    var vfxRaf = 0;

    function syncVfxCanvasSize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = boardStage.clientWidth || 480;
      var h = boardStage.clientHeight || 480;
      vfxCanvas.width = Math.max(1, Math.round(w * dpr));
      vfxCanvas.height = Math.max(1, Math.round(h * dpr));
      vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function ensureVfxLoop() {
      if (!vfxRaf) vfxRaf = requestAnimationFrame(renderVfxFrame);
    }

    function getMetrics() {
      var cs = getComputedStyle(root);
      var cell = parseFloat(cs.getPropertyValue('--sb-cell')) || 48;
      var gap = parseFloat(cs.getPropertyValue('--sb-gap')) || 5;
      var pad = parseFloat(cs.getPropertyValue('--sb-pad')) || 11;
      return { cell: cell, gap: gap, pad: pad, step: cell + gap };
    }

    function blockRect(row, col, width, m) {
      return {
        left: col * m.step,
        top: row * m.step,
        w: width * m.cell + (width - 1) * m.gap
      };
    }

    function spawnBlockBurst(b, count) {
      var m = getMetrics();
      var rect = blockRect(b.row, b.col, b.width, m);
      var cx = m.pad + rect.left + rect.w * 0.5;
      var col = BLOCK_PALETTE[b.color] || '#ffffff';
      var n = count || (8 + b.width * 4);
      for (var i = 0; i < n; i++) {
        var px = m.pad + rect.left + Math.random() * rect.w;
        var py = m.pad + rect.top + Math.random() * m.cell;
        var ang = Math.random() * Math.PI * 2;
        var spd = 1.4 + Math.random() * 4.2;
        vfxParticles.push({
          x: px, y: py,
          vx: Math.cos(ang) * spd + (px - cx) * 0.03,
          vy: Math.sin(ang) * spd - 1.5,
          size: 3.5 + Math.random() * 5.0,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.28,
          color: i % 4 === 0 ? '#ffffff' : col,
          life: 24 + Math.random() * 18,
          maxLife: 42,
          shape: i % 3 === 0 ? 'circle' : 'square'
        });
      }
      ensureVfxLoop();
    }

    function spawnRowBeam(row) {
      var m = getMetrics();
      vfxBeams.push({
        y: m.pad + row * m.step + m.cell * 0.5,
        h: m.cell * 0.92,
        life: 20,
        maxLife: 20
      });
      ensureVfxLoop();
    }

    function spawnRing(row, col, width, color) {
      var m = getMetrics();
      var rect = blockRect(row, col, width, m);
      vfxRings.push({
        x: m.pad + rect.left + rect.w * 0.5,
        y: m.pad + rect.top + m.cell * 0.5,
        r: m.cell * 0.35,
        maxR: Math.max(rect.w, m.cell) * 0.85 + 22,
        color: color || '#ffffff',
        life: 18,
        maxLife: 18
      });
      ensureVfxLoop();
    }

    function spawnPerfectShower() {
      var w = boardStage.clientWidth;
      var h = boardStage.clientHeight;
      for (var i = 0; i < 65; i++) {
        vfxParticles.push({
          x: Math.random() * w,
          y: h * 0.15 + Math.random() * h * 0.45,
          vx: (Math.random() - 0.5) * 6,
          vy: -2.5 - Math.random() * 4.5,
          size: 4 + Math.random() * 5.5,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.3,
          color: BLOCK_PALETTE[i % BLOCK_PALETTE.length],
          life: 36 + Math.random() * 24,
          maxLife: 60,
          shape: i % 2 === 0 ? 'square' : 'circle'
        });
      }
      ensureVfxLoop();
    }

    function triggerBoardShake(power) {
      var px = Math.min(5, power || 2.5);
      boardWrap.style.transform = 'translate(' + ((Math.random() - 0.5) * px * 2).toFixed(1) + 'px,' + ((Math.random() - 0.5) * px * 1.6).toFixed(1) + 'px)';
      setTimeout(function () {
        boardWrap.style.transform = 'translate(' + ((Math.random() - 0.5) * px).toFixed(1) + 'px,' + ((Math.random() - 0.5) * px).toFixed(1) + 'px)';
      }, 45);
      setTimeout(function () { boardWrap.style.transform = ''; }, 95);
    }

    function renderVfxFrame() {
      var w = boardStage.clientWidth;
      var h = boardStage.clientHeight;
      vfxCtx.clearRect(0, 0, w, h);

      for (var i = vfxBeams.length - 1; i >= 0; i--) {
        var bm = vfxBeams[i];
        bm.life--;
        if (bm.life <= 0) { vfxBeams.splice(i, 1); continue; }
        var t = bm.life / bm.maxLife;
        var grad = vfxCtx.createLinearGradient(0, bm.y - bm.h * 0.5, 0, bm.y + bm.h * 0.5);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(255,255,255,' + (0.88 * t).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        vfxCtx.fillStyle = grad;
        vfxCtx.fillRect(0, bm.y - bm.h * 0.5 * (0.4 + 0.6 * t), w, bm.h * (0.4 + 0.6 * t));
      }

      for (var j = vfxRings.length - 1; j >= 0; j--) {
        var rg = vfxRings[j];
        rg.life--;
        if (rg.life <= 0) { vfxRings.splice(j, 1); continue; }
        var p = 1 - rg.life / rg.maxLife;
        var r = rg.r + (rg.maxR - rg.r) * (1 - Math.pow(1 - p, 3));
        vfxCtx.save();
        vfxCtx.globalAlpha = (1 - p) * 0.85;
        vfxCtx.strokeStyle = rg.color;
        vfxCtx.lineWidth = 3.2 * (1 - p) + 0.8;
        vfxCtx.beginPath();
        vfxCtx.arc(rg.x, rg.y, r, 0, Math.PI * 2);
        vfxCtx.stroke();
        vfxCtx.restore();
      }

      for (var k = vfxParticles.length - 1; k >= 0; k--) {
        var pt = vfxParticles[k];
        pt.life--;
        if (pt.life <= 0) { vfxParticles.splice(k, 1); continue; }
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.22;
        pt.vx *= 0.985;
        pt.rot += pt.vrot;
        var alpha = Math.min(1, pt.life / (pt.maxLife * 0.45));
        vfxCtx.save();
        vfxCtx.globalAlpha = alpha;
        vfxCtx.translate(pt.x, pt.y);
        vfxCtx.rotate(pt.rot);
        vfxCtx.fillStyle = pt.color;
        if (pt.shape === 'circle') {
          vfxCtx.beginPath();
          vfxCtx.arc(0, 0, pt.size * 0.5, 0, Math.PI * 2);
          vfxCtx.fill();
        } else {
          vfxCtx.fillRect(-pt.size * 0.5, -pt.size * 0.5, pt.size, pt.size);
        }
        vfxCtx.restore();
      }

      if (vfxParticles.length > 0 || vfxBeams.length > 0 || vfxRings.length > 0) {
        vfxRaf = requestAnimationFrame(renderVfxFrame);
      } else {
        vfxRaf = 0;
      }
    }

    // ---------- 静态网格与充能条 ----------
    function initStaticDom() {
      gridBg.innerHTML = '';
      for (var r = 0; r < E.ROWS; r++) {
        for (var c = 0; c < E.COLS; c++) {
          var cell = document.createElement('div');
          cell.className = 'gcsb-cell';
          gridBg.appendChild(cell);
        }
      }
      rechargeSegs.innerHTML = '';
      for (var s = 0; s < E.SKILL_CHARGE_INTERVAL; s++) {
        var seg = document.createElement('i');
        seg.className = 'gcsb-seg';
        rechargeSegs.appendChild(seg);
      }
      rebuildRowHits();
      syncVfxCanvasSize();
    }

    function rebuildRowHits() {
      var m = getMetrics();
      rowHighlights.innerHTML = '';
      for (var r = 0; r < E.ROWS; r++) {
        (function (rowIdx) {
          var hit = document.createElement('div');
          hit.className = 'gcsb-row-hit';
          hit.style.top = (rowIdx * m.step - 2) + 'px';
          hit.addEventListener('click', function () {
            if (phase !== 'playing' || busy || armedSkill !== 'row') return;
            triggerAction(E.useSkillRow(state, rowIdx));
          });
          rowHighlights.appendChild(hit);
        })(r);
      }
    }

    window.addEventListener('resize', function () {
      rebuildRowHits();
      syncBlockPositionsImmediate();
      syncVfxCanvasSize();
    });

    // ---------- 彩块 DOM 同步 ----------
    function createBlockElement(b, overrideRow) {
      var m = getMetrics();
      var el = document.createElement('div');
      el.className = 'gcsb-block c' + b.color;
      el.dataset.id = String(b.id);
      var rect = blockRect(overrideRow !== undefined ? overrideRow : b.row, b.col, b.width, m);
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.width = rect.w + 'px';

      el.addEventListener('pointerdown', onBlockPointerDown);
      el.addEventListener('pointerenter', onBlockHoverEnter);
      el.addEventListener('pointerleave', onBlockHoverLeave);

      blocksLayer.appendChild(el);
      blockEls.set(b.id, el);
      return el;
    }

    function syncBlockPositionsImmediate() {
      if (!state) return;
      var m = getMetrics();
      for (var i = 0; i < state.blocks.length; i++) {
        var b = state.blocks[i];
        var el = blockEls.get(b.id);
        if (!el) el = createBlockElement(b);
        var rect = blockRect(b.row, b.col, b.width, m);
        el.style.left = rect.left + 'px';
        el.style.top = rect.top + 'px';
        el.style.width = rect.w + 'px';
      }
    }

    function fullRenderBlocks() {
      blocksLayer.innerHTML = '';
      blockEls.clear();
      for (var i = 0; i < state.blocks.length; i++) {
        createBlockElement(state.blocks[i]);
      }
      updateSkillTargetClasses();
    }

    function setCover(visible, title, desc, btnText, scoreNum, rankText) {
      coverEl.hidden = !visible;
      if (!visible) return;
      coverTitle.textContent = title;
      coverDesc.textContent = desc;
      coverBtn.textContent = btnText;
      coverBtn.disabled = phase === 'starting' || phase === 'submitting';
      if (scoreNum !== null && scoreNum !== undefined) {
        coverScore.hidden = false;
        coverScore.textContent = Number(scoreNum).toLocaleString();
      } else {
        coverScore.hidden = true;
      }
      if (rankText) {
        coverRank.hidden = false;
        coverRank.textContent = rankText;
      } else {
        coverRank.hidden = true;
      }
    }

    function updateHud() {
      animateScoreTo(state.score);
      valRank.textContent = E.scoreRank(state.score);
      valTurn.textContent = String(state.turn);
      valLines.textContent = String(state.totalLinesCleared);
      valCombo.textContent = String(state.maxCombo);

      var playable = phase === 'playing' && !busy && state.status === 'playing';
      for (var i = 0; i < skillButtons.length; i++) {
        var btn = skillButtons[i];
        var k = btn.dataset.skill;
        var cnt = state.skills[k];
        btn.querySelector('[data-cnt]').textContent = cnt + '/' + E.SKILL_MAX;
        var pips = btn.querySelectorAll('.gcsb-pip');
        for (var p = 0; p < pips.length; p++) {
          pips[p].classList.toggle('filled', p < cnt);
        }
        btn.disabled = !playable || cnt <= 0;
        btn.classList.toggle('armed', armedSkill === k);
      }

      var doneSteps = E.SKILL_CHARGE_INTERVAL - state.skillCountdown;
      rechargeTxt.innerHTML = '还需 <b>' + state.skillCountdown + '</b> 回合';
      var segEls = rechargeSegs.children;
      for (var s = 0; s < segEls.length; s++) {
        segEls[s].classList.toggle('lit', s < doneSteps);
      }

      var isDanger = phase === 'playing' && E.hasDangerRow(state);
      boardStage.classList.toggle('danger-top', isDanger);

      skillHint.classList.remove('armed', 'warn');
      if (armedSkill) {
        skillHintText.textContent = SKILL_HINTS[armedSkill];
        skillHint.classList.add('armed');
      } else if (isDanger) {
        skillHintText.textContent = '即将触顶，善用技能清理空间';
        skillHint.classList.add('warn');
      } else {
        skillHintText.textContent = '左右拖动彩块，填满整行即可消除';
      }

      startBtn.disabled = phase === 'starting' || phase === 'submitting';
      startBtn.textContent = phase === 'starting' ? '开局中…' : (phase === 'playing' ? '重新开局' : '开始游戏');
      statusPill.textContent =
        phase === 'playing' ? '对局进行中' :
        (phase === 'starting' ? '正在开局…' :
        (phase === 'submitting' ? '正在校验成绩…' :
        (phase === 'done' ? '本局已结算' : '准备开局')));

      updateSkillTargetClasses();
    }

    function updateSkillTargetClasses() {
      var isBlockSkill = phase === 'playing' && (armedSkill === 'single' || armedSkill === 'color' || armedSkill === 'swap');
      blockEls.forEach(function (el) {
        el.classList.toggle('skill-target', isBlockSkill);
        if (armedSkill !== 'color') el.classList.remove('same-color-glow');
      });
      var hits = rowHighlights.querySelectorAll('.gcsb-row-hit');
      for (var i = 0; i < hits.length; i++) {
        hits[i].classList.toggle('selectable', phase === 'playing' && armedSkill === 'row' && !busy);
      }
    }

    function clearSameColorGlow() {
      blockEls.forEach(function (el) { el.classList.remove('same-color-glow'); });
    }

    function onBlockHoverEnter(ev) {
      if (phase !== 'playing' || busy || armedSkill !== 'color') return;
      var id = Number(ev.currentTarget.dataset.id);
      var b = state.blocks.find(function (x) { return x.id === id; });
      if (!b) return;
      clearSameColorGlow();
      state.blocks.forEach(function (x) {
        if (x.color === b.color) {
          var el = blockEls.get(x.id);
          if (el) el.classList.add('same-color-glow');
        }
      });
    }

    function onBlockHoverLeave() {
      if (armedSkill === 'color') clearSameColorGlow();
    }

    function spawnFloat(text, row, variant) {
      var m = getMetrics();
      var tip = document.createElement('div');
      tip.className = 'gcsb-float' + (variant ? ' ' + variant : '');
      tip.textContent = text;
      tip.style.top = (Math.max(0.4, row) * m.step) + 'px';
      fxLayer.appendChild(tip);
      setTimeout(function () { tip.remove(); }, 950);
    }

    function wait(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    // ---------- 动画回放与成绩提交 ----------
    async function playEvents(events) {
      var m = getMetrics();
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        if (ev.type === 'slide') {
          var el = blockEls.get(ev.blockId);
          if (el) el.style.left = (ev.toCol * m.step) + 'px';
          await wait(100);
        } else if (ev.type === 'skill_swap') {
          var swEl = blockEls.get(ev.blockId);
          var swB = state.blocks.find(function (x) { return x.id === ev.blockId; });
          var swW = swB ? swB.width : 1;
          var colHex = swB ? BLOCK_PALETTE[swB.color] : '#ffffff';
          Sfx.skillSwap();
          spawnRing(ev.fromRow, ev.fromCol, swW, '#ffffff');
          if (swEl) {
            swEl.style.left = (ev.toCol * m.step) + 'px';
            swEl.style.top = (ev.toRow * m.step) + 'px';
          }
          spawnRing(ev.toRow, ev.toCol, swW, colHex);
          await wait(145);
        } else if (ev.type === 'skill_single') {
          var sEl = blockEls.get(ev.block.id);
          Sfx.skillSingle();
          spawnRing(ev.block.row, ev.block.col, ev.block.width, BLOCK_PALETTE[ev.block.color]);
          spawnBlockBurst(ev.block, 16);
          if (sEl) sEl.classList.add('clearing');
          spawnFloat('单点消除', ev.block.row, '');
          await wait(210);
          if (sEl) { sEl.remove(); blockEls.delete(ev.block.id); }
        } else if (ev.type === 'skill_row') {
          Sfx.skillRow();
          spawnRowBeam(ev.row);
          triggerBoardShake(3.2);
          ev.blocks.forEach(function (b) {
            var bel = blockEls.get(b.id);
            if (bel) bel.classList.add('clearing');
            spawnBlockBurst(b, 10);
          });
          spawnFloat('整行消除 +' + ev.points, ev.row, 'combo');
          await wait(235);
          ev.blocks.forEach(function (b) {
            var bel = blockEls.get(b.id);
            if (bel) { bel.remove(); blockEls.delete(b.id); }
          });
        } else if (ev.type === 'skill_color') {
          Sfx.skillColor();
          triggerBoardShake(3.5);
          var avgRow = 4;
          if (ev.blocks.length > 0) {
            avgRow = ev.blocks.reduce(function (acc, b) { return acc + b.row; }, 0) / ev.blocks.length;
          }
          ev.blocks.forEach(function (b) {
            var cel = blockEls.get(b.id);
            if (cel) cel.classList.add('clearing');
            spawnRing(b.row, b.col, b.width, BLOCK_PALETTE[b.color]);
            spawnBlockBurst(b, 12);
          });
          spawnFloat('清除同色 +' + ev.points, avgRow, 'combo');
          await wait(250);
          ev.blocks.forEach(function (b) {
            var cel = blockEls.get(b.id);
            if (cel) { cel.remove(); blockEls.delete(b.id); }
          });
        } else if (ev.type === 'drop') {
          var maxDist = 1;
          ev.moves.forEach(function (mv) {
            var dist = mv.toRow - mv.fromRow;
            if (dist > maxDist) maxDist = dist;
            var del = blockEls.get(mv.id);
            if (del) {
              del.classList.remove('land-bounce');
              del.style.top = (mv.toRow * m.step) + 'px';
            }
          });
          await wait(165);
          Sfx.land(maxDist);
          ev.moves.forEach(function (mv) {
            var del = blockEls.get(mv.id);
            if (del) {
              void del.offsetWidth;
              del.classList.add('land-bounce');
            }
          });
          await wait(45);
        } else if (ev.type === 'clear') {
          Sfx.clear(ev.combo, ev.rows.length);
          if (ev.combo >= 2 || ev.rows.length >= 2) triggerBoardShake(2.4 + ev.combo * 0.9);
          ev.rows.forEach(function (r) { spawnRowBeam(r); });
          ev.blocks.forEach(function (b) {
            var clel = blockEls.get(b.id);
            if (clel) clel.classList.add('clearing');
            spawnBlockBurst(b, 9);
          });
          var label = ev.combo > 1
            ? ('连击 ×' + ev.combo + '  +' + ev.points)
            : (ev.rows.length > 1 ? ('多行消除 +' + ev.points) : ('+' + ev.points));
          spawnFloat(label, ev.rows[0], (ev.combo > 1 || ev.rows.length > 1) ? 'combo' : '');
          await wait(235);
          ev.blocks.forEach(function (b) {
            var clel = blockEls.get(b.id);
            if (clel) { clel.remove(); blockEls.delete(b.id); }
          });
        } else if (ev.type === 'perfect_clear') {
          Sfx.perfectClear();
          spawnPerfectShower();
          triggerBoardShake(4.2);
          spawnFloat('★ 全盘清空 +' + ev.points + ' ★', 3.5, 'perfect');
          await wait(300);
        } else if (ev.type === 'rise') {
          Sfx.rise();
          blockEls.forEach(function (rel) {
            var curTop = parseFloat(rel.style.top) || 0;
            rel.style.top = (curTop - m.step) + 'px';
          });
          var spawnedEls = [];
          ev.newBlocks.forEach(function (b) {
            var nel = createBlockElement(b, E.ROWS);
            spawnedEls.push({ el: nel, targetRow: b.row });
          });
          void blocksLayer.offsetWidth;
          spawnedEls.forEach(function (item) {
            item.el.style.top = (item.targetRow * m.step) + 'px';
          });
          await wait(200);
        } else if (ev.type === 'skill_gain') {
          Sfx.skillGain();
          var gbtn = root.querySelector('.gcsb-sk-btn[data-skill="' + ev.skill + '"]');
          if (gbtn) {
            gbtn.classList.remove('recharged');
            void gbtn.offsetWidth;
            gbtn.classList.add('recharged');
          }
        } else if (ev.type === 'game_over') {
          Sfx.gameOver();
        }
      }
    }

    function submitResult() {
      if (phase !== 'playing') return;
      phase = 'submitting';
      updateHud();
      setCover(
        true,
        '正在校验成绩…',
        '回合 ' + state.turn + ' · 消除 ' + state.totalLinesCleared + ' 行 · 最高连击 ' + state.maxCombo + '×',
        '提交中…',
        state.score,
        '评价：' + E.scoreRank(state.score)
      );
      var payload = {
        v: '1',
        score: String(state.score),
        actions: E.encodeActions(state.actionLog)
      };
      var title = E.scoreRank(state.score) + ' · ' + state.turn + ' 回合';
      api.submit(info, payload, title).then(function () {
        phase = 'done';
        setCover(
          true,
          '本局结算',
          '回合 ' + state.turn + ' · 消除 ' + state.totalLinesCleared + ' 行 · 最高连击 ' + state.maxCombo + '×',
          '再来一局',
          state.score,
          '评价：' + E.scoreRank(state.score)
        );
        updateHud();
      });
    }

    async function triggerAction(res) {
      if (!res || !res.ok) return;
      busy = true;
      armedSkill = null;
      clearSameColorGlow();
      updateHud();
      await playEvents(res.events);
      var aliveIds = new Set(state.blocks.map(function (b) { return b.id; }));
      Array.from(blockEls.keys()).forEach(function (id) {
        if (!aliveIds.has(id)) {
          var el = blockEls.get(id);
          if (el) el.remove();
          blockEls.delete(id);
        }
      });
      syncBlockPositionsImmediate();
      busy = false;
      updateHud();
      if (state.status === 'over') {
        submitResult();
      }
    }

    // ---------- 拖拽与点选 ----------
    function showGhost(row, col, width, valid) {
      var m = getMetrics();
      var r = blockRect(row, col, width, m);
      ghostBox.style.left = (m.pad + r.left) + 'px';
      ghostBox.style.top = (m.pad + r.top) + 'px';
      ghostBox.style.width = r.w + 'px';
      ghostBox.style.height = m.cell + 'px';
      ghostBox.classList.toggle('invalid', !valid);
      ghostBox.style.display = 'block';
    }

    function hideGhost() { ghostBox.style.display = 'none'; }

    function onBlockPointerDown(ev) {
      if (phase !== 'playing' || busy || state.status !== 'playing') return;
      if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === 'mouse') return;

      var el = ev.currentTarget;
      var id = Number(el.dataset.id);
      var b = state.blocks.find(function (x) { return x.id === id; });
      if (!b) return;

      if (armedSkill === 'single') {
        ev.preventDefault();
        triggerAction(E.useSkillSingle(state, id));
        return;
      }
      if (armedSkill === 'color') {
        ev.preventDefault();
        triggerAction(E.useSkillColor(state, id));
        return;
      }
      if (armedSkill === 'row') {
        ev.preventDefault();
        triggerAction(E.useSkillRow(state, b.row));
        return;
      }

      ev.preventDefault();
      Sfx.grab();
      var m = getMetrics();
      var isFreeSwap = armedSkill === 'swap';
      var range = isFreeSwap ? null : E.getSlideRange(state, id);

      if (el.setPointerCapture) {
        try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      }
      el.classList.remove('land-bounce');
      el.classList.add('dragging');

      dragCtx = {
        id: id,
        el: el,
        block: { row: b.row, col: b.col, width: b.width },
        mode: isFreeSwap ? 'swap' : 'slide',
        range: range,
        startX: ev.clientX,
        startY: ev.clientY,
        origLeft: b.col * m.step,
        origTop: b.row * m.step,
        targetRow: b.row,
        targetCol: b.col,
        lastTickRow: b.row,
        lastTickCol: b.col,
        valid: false,
        m: m
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }

    function onPointerMove(ev) {
      if (!dragCtx) return;
      var d = dragCtx;
      var m = d.m;
      var dx = ev.clientX - d.startX;
      var dy = ev.clientY - d.startY;

      if (d.mode === 'slide') {
        var minLeft = d.range.minCol * m.step;
        var maxLeft = d.range.maxCol * m.step;
        var clampedLeft = Math.max(minLeft, Math.min(maxLeft, d.origLeft + dx));
        d.el.style.left = clampedLeft + 'px';

        var snapCol = Math.max(d.range.minCol, Math.min(d.range.maxCol, Math.round(clampedLeft / m.step)));
        if (snapCol !== d.lastTickCol) {
          d.lastTickCol = snapCol;
          Sfx.slideTick();
        }
        d.targetCol = snapCol;
        d.targetRow = d.block.row;
        d.valid = (snapCol !== d.block.col);
        if (d.valid) showGhost(d.block.row, snapCol, d.block.width, true);
        else hideGhost();
      } else {
        var maxLeftF = (E.COLS - d.block.width) * m.step;
        var maxTopF = (E.ROWS - 1) * m.step;
        var freeLeft = Math.max(0, Math.min(maxLeftF, d.origLeft + dx));
        var freeTop = Math.max(0, Math.min(maxTopF, d.origTop + dy));
        d.el.style.left = freeLeft + 'px';
        d.el.style.top = freeTop + 'px';

        var snapColF = Math.max(0, Math.min(E.COLS - d.block.width, Math.round(freeLeft / m.step)));
        var snapRowF = Math.max(0, Math.min(E.ROWS - 1, Math.round(freeTop / m.step)));
        if (snapColF !== d.lastTickCol || snapRowF !== d.lastTickRow) {
          d.lastTickCol = snapColF;
          d.lastTickRow = snapRowF;
          Sfx.slideTick();
        }
        d.targetRow = snapRowF;
        d.targetCol = snapColF;
        d.valid = E.canPlaceFree(state, d.id, snapRowF, snapColF);
        if (snapRowF !== d.block.row || snapColF !== d.block.col) {
          showGhost(snapRowF, snapColF, d.block.width, d.valid);
        } else {
          hideGhost();
        }
      }
    }

    function onPointerUp() {
      if (!dragCtx) return;
      var d = dragCtx;
      dragCtx = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);

      d.el.classList.remove('dragging');
      hideGhost();

      if (d.valid) {
        if (d.mode === 'slide') {
          triggerAction(E.slideBlock(state, d.id, d.targetCol));
        } else {
          triggerAction(E.useSkillSwap(state, d.id, d.targetRow, d.targetCol));
        }
      } else {
        d.el.style.left = d.origLeft + 'px';
        d.el.style.top = d.origTop + 'px';
      }
    }

    // ---------- 开局与按钮 ----------
    function beginGame() {
      if (phase === 'starting' || phase === 'submitting') return;
      ensureAudio();
      Sfx.skillArm();
      phase = 'starting';
      busy = false;
      armedSkill = null;
      dragCtx = null;
      hideGhost();
      updateHud();
      setCover(true, '正在开局…', '正在从服务器获取本局棋盘种子，请稍候…', '开局中…', null, null);

      api.start().then(function (res) {
        if (!res) {
          phase = 'ready';
          setCover(true, '滑块消除', '左右拖动彩块填满整行即可消除并触发连锁高分！巧用四大消除技能清理空间，冲击排行榜！', '开始游戏', null, null);
          updateHud();
          return;
        }
        info = res;
        state = E.createGame(res.seed);
        phase = 'playing';
        shownScore = 0;
        if (scoreRaf) { cancelAnimationFrame(scoreRaf); scoreRaf = 0; }
        valScore.textContent = '0';
        fullRenderBlocks();
        setCover(false);
        syncVfxCanvasSize();
        updateHud();
      });
    }

    function syncSoundBtn() {
      soundLabel.textContent = soundOn ? '音效 开' : '音效 关';
      soundBtn.classList.toggle('is-muted', !soundOn);
    }

    soundBtn.addEventListener('click', function () {
      soundOn = !soundOn;
      try { window.localStorage.setItem('gcm_sound', soundOn ? '1' : '0'); } catch (e) {}
      syncSoundBtn();
      if (soundOn) Sfx.skillArm();
    });

    startBtn.addEventListener('click', beginGame);
    coverBtn.addEventListener('click', beginGame);

    function cancelArmedSkill() {
      if (!armedSkill) return;
      armedSkill = null;
      clearSameColorGlow();
      updateHud();
    }

    cancelSkillBtn.addEventListener('click', cancelArmedSkill);

    skillButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (phase !== 'playing' || busy || state.status !== 'playing') return;
        var k = btn.dataset.skill;
        if (state.skills[k] <= 0) return;
        armedSkill = (armedSkill === k) ? null : k;
        if (armedSkill) Sfx.skillArm();
        clearSameColorGlow();
        updateHud();
      });
    });

    window.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') cancelArmedSkill();
    });

    syncSoundBtn();
    initStaticDom();
    fullRenderBlocks();
    updateHud();
  });
})();

try { delete window.__SlideBlocksCore; delete window.SlideBlocksEngine; } catch (e) {}
