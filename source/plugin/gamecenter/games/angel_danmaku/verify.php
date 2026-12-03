<?php
/* 天使弹幕祭 v14 · 两关服务端校验（Easy 可见 / Normal、Hard hidden）
 * 游戏与规则 (C) 2026 Carinoasd；v14 制作 小典 / Codex；论坛接入 小蓝。
 *
 * 客户端只送 {replay:<JSON>, score:<int>}；本文件解码每关 5 字节/帧输入，
 * 先重放第一关拿真实结算与资源，再把资源交给第二关重放；只返回服务端重算总分。
 * 任一关未通关、辅助局、改分、改输入、规则/难度不符都返回 ok=0。
 */
if (!defined('IN_DISCUZ')) {
    exit('Access Denied');
}
if (!defined('DANMAKU_P0_LOCAL')) {
    define('DANMAKU_P0_LOCAL', true);
}

require_once __DIR__ . '/campaign/server/stage1.php';
require_once __DIR__ . '/campaign/server/stage2.php';

function danmaku_campaign_v14_rules(): array {
    static $rules = null;
    if ($rules === null) {
        $raw = file_get_contents(__DIR__ . '/campaign/server/lib/rules.json');
        if ($raw === false) {
            throw new RuntimeException('规则文件缺失');
        }
        $rules = json_decode($raw, true);
        if (!is_array($rules)) {
            throw new RuntimeException('规则文件无效');
        }
    }
    return $rules;
}

function danmaku_campaign_v14_stage2_rule(string $difficulty): string {
    $map = [
        'easy' => 'danmaku-campaign-easy-v6',
        'normal' => 'danmaku-campaign-normal-v3',
        'hard' => 'danmaku-campaign-hard-v3',
    ];
    return $map[$difficulty] ?? '';
}

function danmaku_campaign_v14_reason(string $message): string {
    $known = [
        '成绩字段无效', '回放版本不符', '难度与入口不符', '辅助局不记录',
        '缺少关卡回放', '关卡顺序不符', '第一关回放未通过', '第二关回放未通过',
        '总分不符', '服务端重算分数不符', '第二关入口尚未接入',
    ];
    return in_array($message, $known, true) ? $message : '回放数据不一致';
}

/**
 * @return array{ok:int,score?:int,minms?:int,stats?:array,reason?:string}
 */
function danmaku_campaign_v14_verify(array $data, string $gkey, string $difficulty): array {
    try {
        $allowed = ['replay', 'score', 'formhash', 'game', 'token', '_chunks', 'stats', 'submit', 'inajax'];
        if (!isset($data['replay'], $data['score'])) {
            throw new RuntimeException('成绩字段无效');
        }
        if (!is_string($data['replay'] ?? null) || $data['replay'] === '') {
            throw new RuntimeException('缺少关卡回放');
        }
        $payload = json_decode($data['replay'], true);
        if (!is_array($payload)) {
            throw new RuntimeException('回放版本不符');
        }
        $pkeys = ['version', 'difficulty', 'rule', 'assist', 'stages', 'score'];
        if (count($payload) !== count($pkeys) || array_diff(array_keys($payload), $pkeys)) {
            throw new RuntimeException('成绩字段无效');
        }
        if ((int)($payload['version'] ?? 0) !== 2) {
            throw new RuntimeException('回放版本不符');
        }
        if (($payload['difficulty'] ?? '') !== $difficulty) {
            throw new RuntimeException('难度与入口不符');
        }
        if (!empty($payload['assist'])) {
            throw new RuntimeException('辅助局不记录');
        }
        $stages = $payload['stages'] ?? null;
        if (!is_array($stages) || count($stages) !== 2) {
            throw new RuntimeException('缺少关卡回放');
        }
        if ((int)($stages[0]['stage'] ?? 0) !== 1 || (int)($stages[1]['stage'] ?? 0) !== 2) {
            throw new RuntimeException('关卡顺序不符');
        }
        $rules = danmaku_campaign_v14_rules();
        $stage1 = $stages[0];
        $stage1['stage'] = 1;
        $stage1['v'] = 1;
        $stage1['assist'] = false;
        $result1 = danmaku_campaign_stage1_verify($stage1, $rules);
        if (!$result1['ok']) {
            throw new RuntimeException('第一关回放未通过');
        }
        $arrival = $result1['arrival'] ?? null;
        if (!is_array($arrival) || !is_array($arrival['player'] ?? null)) {
            throw new RuntimeException('第一关回放未通过');
        }
        $player = $arrival['player'];
        $resources = [
            'lives' => (int)$player['lives'],
            'bombs' => (int)$player['bombs'],
            'power' => (int)$player['power'],
            'invul' => (int)$arrival['invul'],
            'cooldown' => (int)$arrival['cooldown'],
            'x' => (int)$player['x'],
            'y' => (int)$player['y'],
        ];
        $stage2 = $stages[1];
        $stage2['stage'] = 2;
        $stage2['v'] = 1;
        $stage2['assist'] = false;
        $stage2['rule'] = danmaku_campaign_v14_stage2_rule($difficulty);
        $stage2['resources'] = $resources;
        $result2 = danmaku_stage02_verify($stage2, DanmakuStage02Rules::base());
        if (!$result2['ok']) {
            throw new RuntimeException('第二关回放未通过');
        }
        $total = (int)$result1['score'] + (int)$result2['score'];
        $sent = (int)($payload['score'] ?? -1);
        if ($total !== $sent || $total !== (int)($data['score'] ?? -1)) {
            throw new RuntimeException('总分不符');
        }
        return [
            'ok' => 1,
            'score' => $total,
            'minms' => (int)$result1['minms'] + (int)$result2['minms'],
            'stats' => [
                '难度' => $difficulty,
                '结果' => '两关通关',
                '第一关' => (int)$result1['score'],
                '第二关' => (int)$result2['score'],
                '总分' => $total,
            ],
        ];
    } catch (Throwable $error) {
        return ['ok' => 0, 'reason' => danmaku_campaign_v14_reason($error->getMessage())];
    }
}

function danmaku_campaign_verify(array $data, string $gkey, string $difficulty): array {
    $payload = is_string($data['replay'] ?? null) ? json_decode($data['replay'], true) : null;
    if (is_array($payload) && in_array($payload['version'] ?? null, [3, 4, 5], true)) {
        require_once __DIR__ . '/campaign/server/replay.php';
        return danmaku_campaign_php_verify($payload, $data['score'] ?? null, $difficulty);
    }
    return danmaku_campaign_v14_verify($data, $gkey, $difficulty);
}

class gamecenter_verify_angel_danmaku {
    public static function verify($seed, array $data) {
        return danmaku_campaign_verify($data, 'angel_danmaku', 'easy');
    }
}

class gamecenter_verify_angel_danmaku_normal {
    public static function verify($seed, array $data) {
        return danmaku_campaign_verify($data, 'angel_danmaku_normal', 'normal');
    }
}

class gamecenter_verify_angel_danmaku_hard {
    public static function verify($seed, array $data) {
        return danmaku_campaign_verify($data, 'angel_danmaku_hard', 'hard');
    }
}
