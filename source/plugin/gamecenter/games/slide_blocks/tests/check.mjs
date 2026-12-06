/**
 * JS ↔ 真实 PHP 8.3 跨语言确定性差分对拍 & 作弊拦截验证
 * 运行：node tests/check.mjs（可通过 PHP_BIN 环境变量指定 php.exe）
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const dir = path.dirname(fileURLToPath(import.meta.url));
const gameJsCode = fs.readFileSync(path.join(dir, '..', 'game.js'), 'utf8');
const mod = { exports: {} };
const sandbox = {
  console,
  Math,
  Date,
  setTimeout,
  clearTimeout,
  module: mod,
  exports: mod.exports,
  GameCenter: { register() {} },
};
sandbox.window = sandbox;
vm.runInNewContext(gameJsCode, sandbox);
const E = mod.exports;
assert.ok(E && typeof E.createGame === 'function', 'Failed to load SlideBlocksEngine from ../game.js');
const cliPhp = path.join(dir, 'verify-cli.php');
const phpBin = process.env.PHP_BIN || (fs.existsSync('E:\\dzx5-env\\php\\php.exe') ? 'E:\\dzx5-env\\php\\php.exe' : 'php');

function callPhp(seed, data) {
  const out = execFileSync(phpBin, [cliPhp], {
    input: JSON.stringify({ seed, data }),
    encoding: 'utf8',
    maxBuffer: 1024 * 1024
  });
  return JSON.parse(out);
}

// 1. 语法与清单检查：verify.php & game.json & game.js
execFileSync(phpBin, ['-l', path.join(dir, '..', 'verify.php')], { stdio: 'inherit' });
execFileSync(process.execPath, ['--check', path.join(dir, '..', 'game.js')], { stdio: 'inherit' });
const manifest = JSON.parse(fs.readFileSync(path.join(dir, '..', 'game.json'), 'utf8'));
assert.equal(manifest.name, '滑块消除');
assert.equal(manifest.order, 'desc');

// 2. 60 局随机种子 + 真实完整对局（含普通滑动、全部 4 种技能、技能充能、消行与终局），JS 与 PHP 100% 逐分一致
let totalVerified = 0;
let totalActions = 0;
let maxScore = 0;
const tStart = Date.now();

function playFullGame(seed) {
  const st = E.createGame(seed);
  let simRng = ((seed * 1337) % 2147483646) + 1;
  const nextPick = (n) => {
    simRng = (simRng * 48271) % 2147483647;
    return simRng % n;
  };

  let guard = 0;
  while (st.status === 'playing' && guard < 1200) {
    guard++;
    const usableSkills = E.SKILL_KEYS.filter(k => st.skills[k] > 0);
    if (usableSkills.length > 0 && st.blocks.length > 0 && nextPick(6) === 0) {
      const sk = usableSkills[nextPick(usableSkills.length)];
      let r = { ok: false };
      if (sk === 'single') {
        r = E.useSkillSingle(st, st.blocks[nextPick(st.blocks.length)].id);
      } else if (sk === 'row') {
        r = E.useSkillRow(st, st.blocks[nextPick(st.blocks.length)].row);
      } else if (sk === 'color') {
        r = E.useSkillColor(st, st.blocks[nextPick(st.blocks.length)].id);
      } else if (sk === 'swap') {
        const b = st.blocks[nextPick(st.blocks.length)];
        outer: for (let rr = 0; rr < E.ROWS; rr++) {
          for (let cc = 0; cc <= E.COLS - b.width; cc++) {
            if (E.canPlaceFree(st, b.id, rr, cc)) {
              r = E.useSkillSwap(st, b.id, rr, cc);
              break outer;
            }
          }
        }
      }
      if (r.ok) continue;
    }

    const movable = [];
    for (const b of st.blocks) {
      const range = E.getSlideRange(st, b.id);
      if (range && (range.minCol < b.col || range.maxCol > b.col)) {
        movable.push({ b, range });
      }
    }
    if (movable.length === 0) break;

    const pick = movable[nextPick(movable.length)];
    const cands = [];
    for (let c = pick.range.minCol; c <= pick.range.maxCol; c++) {
      if (c !== pick.b.col) cands.push(c);
    }
    const res = E.slideBlock(st, pick.b.id, cands[nextPick(cands.length)]);
    assert.equal(res.ok, true);
  }
  return st;
}

let sampleSeed = 400001;
let sampleGame = null;

for (let i = 0; i < 60; i++) {
  const seed = 400001 + i * 7919;
  const g = playFullGame(seed);
  assert.equal(g.status, 'over', `seed ${seed} did not reach game over`);
  if (!sampleGame) {
    sampleSeed = seed;
    sampleGame = g;
  }

  const encoded = E.encodeActions(g.actionLog);
  const res = callPhp(seed, { v: '1', score: String(g.score), actions: encoded });
  assert.equal(res.ok, 1, `PHP rejected valid game seed=${seed}: ${JSON.stringify(res)}`);
  assert.equal(res.score, g.score, `Score mismatch on seed=${seed}: js=${g.score} php=${res.score}`);
  assert.equal(res.minms, g.actionLog.length * 250, `minms mismatch on seed=${seed}`);
  if (res.score > maxScore) maxScore = res.score;
  totalActions += g.actionLog.length;
  totalVerified++;
}

const elapsedMs = Date.now() - tStart;
console.log(`JS <-> PHP 8.3 parity PASS: ${totalVerified}/60 full games (${totalActions} actions, ${elapsedMs}ms, maxScore=${maxScore.toLocaleString()})`);

// 3. 篡改与非法数据必须全部拒绝
const goodActions = E.encodeActions(sampleGame.actionLog);
const goodScore = String(sampleGame.score);
const parts = goodActions.split(',');

const badCases = [
  ['tampered-score-plus1', sampleSeed, { v: '1', score: String(sampleGame.score + 1), actions: goodActions }],
  ['tampered-score-999999', sampleSeed, { v: '1', score: '999999', actions: goodActions }],
  ['wrong-version', sampleSeed, { v: '2', score: goodScore, actions: goodActions }],
  ['unfinished-game', sampleSeed, { v: '1', score: goodScore, actions: parts.slice(0, Math.max(1, parts.length - 2)).join(',') }],
  ['extra-action-after-over', sampleSeed, { v: '1', score: goodScore, actions: goodActions + ',s1:1' }],
  ['unauthorized-row-skill', sampleSeed, { v: '1', score: goodScore, actions: 's2:8,' + goodActions }],
  ['invalid-block-id', sampleSeed, { v: '1', score: goodScore, actions: 'm:999999:0' }],
  ['negative-col', sampleSeed, { v: '1', score: goodScore, actions: 'm:1:-1' }],
  ['wrong-seed', sampleSeed + 1, { v: '1', score: goodScore, actions: goodActions }],
  ['empty-actions', sampleSeed, { v: '1', score: '0', actions: '' }],
  ['missing-actions', sampleSeed, { v: '1', score: goodScore }]
];

for (const [name, s, payload] of badCases) {
  const r = callPhp(s, payload);
  assert.equal(r.ok, 0, `expected rejection for ${name}, got ${JSON.stringify(r)}`);
}
console.log(`Anti-cheat rejection PASS: ${badCases.length}/${badCases.length} tampered payloads rejected.`);
