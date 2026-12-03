<?php
/* (C) 2026 Carinoasd. Campaign stage 1 deterministic replay verifier: 小蓝 / php-stage1.
 *
 * Replays the v14 campaign stage 1 (星穹回廊) exactly as the browser build does:
 *   stage 1 base   = campaign/server/lib/stage.php (DanmakuStage01, v14 rules)
 *   difficulty v11 = mob durability [1,128,450] for normal/hard (difficulty-flow-v11.js)
 *   feedback v12   = elite stay + player recovery + death delay (feedback-flow-v12.js)
 *   flow v1        = 100-tick handoff after the stage clears (flow-v1.js)
 *
 * The verifier never trusts the client score: it decodes the 5-byte/tick input
 * stream, replays it, recomputes the score and only then answers ok.
 *
 * Payload (the stage 1 slice of window.CampaignReplay.records, packed):
 *   {stage:1, v:1, rule:"danmaku-campaign-easy-v6", assist:false,
 *    ticks:<int>, input:<base64>, score:<int>}
 *
 * NOTE: lib/*.php carry a `PHP_SAPI !== 'cli'` guard, so this file can only load
 * from a CLI process today. Serving it from php-cgi needs that guard relaxed in
 * lib/engine.php, lib/battle.php, lib/stage.php, lib/weapons.php,
 * lib/boss-patterns.php and the hard-* helpers - see tests/stage1/README.md.
 */
declare(strict_types=1);

if (!defined('DANMAKU_P0_LOCAL')) {
    define('DANMAKU_P0_LOCAL', true);
}
require_once __DIR__ . '/lib/stage.php';

final class DanmakuStage1Reject extends RuntimeException {
    public string $reason;
    public function __construct(string $reason, string $message) {
        parent::__construct($message);
        $this->reason = $reason;
    }
}

/* ---------------------------------------------------------------------------
 * Difficulty table: campaign rule id -> v14 stage rule id.
 * Source: difficulty-flow-v10.js firstRule() + feedback-flow-v12.js ruleFor().
 * ------------------------------------------------------------------------- */
final class DanmakuCampaignStage1Rules {
    public const HANDOFF_TICKS = 100;
    public const RECOVERY_DELAY = 36;
    public const RECOVERY_PROTECT = 240;
    public const RECOVERY_CLEAR = 72;
    public const ELITE_EXTRA_TICKS = 180;
    public const HIT_INVULNERABILITY = 276;
    /* difficulty-flow-v11.js HP = [1,128,450] applied to normal/hard only. */
    public const MOB_HP = [1, 128, 450];

    public const TABLE = [
        'easy' => ['rule' => 'danmaku-campaign-easy-v6', 'stage' => DanmakuStage01::CORNER_RULE],
        'normal' => ['rule' => 'danmaku-campaign-normal-v3', 'stage' => DanmakuStage01::NORMAL_CORNER_RULE],
        'hard' => ['rule' => 'danmaku-campaign-hard-v3', 'stage' => DanmakuStage01::HARD_V3_RULE],
    ];

    public static function resolve(string $campaignRule): array {
        foreach (self::TABLE as $difficulty => $entry) {
            if ($entry['rule'] === $campaignRule) return ['difficulty' => $difficulty] + $entry;
        }
        throw new DanmakuStage1Reject('bad_rule', '第一关难度规则无效');
    }

    /* difficulty-flow-v11.js rules(): stage 1 enemy durability. */
    public static function mobDurability(array $rules): array {
        if (!isset($rules['stage01']['types'])) return $rules;
        foreach (self::MOB_HP as $index => $hp) {
            $rules['stage01']['types'][$index]['hp'] = $hp;
        }
        return $rules;
    }

    /* elite-stay-v12.js rules(): +3s guard stay, longer hit invulnerability. */
    public static function eliteStay(array $rules, int $stage): array {
        if (isset($rules['feedbackV12']['stage']) && $rules['feedbackV12']['stage'] === $stage) return $rules;
        if ($stage === 1) {
            $paths = $rules['stage01']['paths'];
            $path = $paths[2];
            $height = PHP_INT_MIN;
            foreach ($path as $frame) $height = max($height, $frame[1]);
            $end = count($path) - 1;
            while ($end > 0 && $path[$end][1] !== $height) $end--;
            $pause = array_fill(0, self::ELITE_EXTRA_TICKS, $path[$end]);
            array_splice($path, $end + 1, 0, $pause);
            $paths[2] = $path;
            $rules['stage01']['paths'] = $paths;
            $rules['stage01']['types'][2]['life'] += self::ELITE_EXTRA_TICKS;
        }
        $rules['feedbackV12'] = ['stage' => $stage, 'eliteExtraTicks' => self::ELITE_EXTRA_TICKS];
        $rules['player']['hitInvulnerabilityTicks'] = self::HIT_INVULNERABILITY;
        return $rules;
    }
}

/* ---------------------------------------------------------------------------
 * Sim subclass: only adds the two v12 hooks the base sim has no slot for.
 *  - fire() is muted while the ship is hidden by the recovery sequence
 *  - recovery snapshot field
 * ------------------------------------------------------------------------- */
class DanmakuCampaignStage1Sim extends DanmakuStage01Sim {
    public bool $fireSuppressed = false;
    public ?array $recovery = null;

    public function fire(array $input): void {
        if ($this->fireSuppressed) return;
        parent::fire($input);
    }

    public function snapshot(): array {
        $result = parent::snapshot();
        $result['recovery'] = $this->recovery === null ? null : $this->recovery;
        return $result;
    }
}

/* ---------------------------------------------------------------------------
 * Stage subclass: keeps every phase Sim a DanmakuCampaignStage1Sim so the v12
 * hooks survive phase replacement (DanmakuStage01::replace() hard-codes the base
 * class).
 * ------------------------------------------------------------------------- */
class DanmakuCampaignStage1Stage extends DanmakuStage01 {
    public function __construct(array $rules, bool $assist, string $rule) {
        parent::__construct($rules, $assist, $rule);
        $this->sim = new DanmakuCampaignStage1Sim($this->rules, -1, $assist, $rule);
        $this->stats = &$this->sim->stats;
    }

    /* Verbatim copy of DanmakuStage01::replace() with the subclassed sim; keep in
     * sync if lib/stage.php changes. The only addition is the recovery transfer
     * that player-recovery-v12.js does in its replace() wrapper. */
    public function replace(int $index): void {
        $old = $this->sim;
        $next = new DanmakuCampaignStage1Sim($this->rules, $index, $this->assist, $this->rule);
        if ($next->hardMode) $next->musicTick = $index === 0 ? 0 : $old->musicTick;
        foreach ($old->drops as $item) $old->collect($item);
        $old->drops = [];
        $next->player = $old->player;
        $next->player['px'] = $old->player['x'];
        $next->player['py'] = $old->player['y'];
        $next->player['invulUntil'] = max(0, $old->player['invulUntil'] - $old->tick);
        $next->stats = $this->stats;
        $next->nextEnemy = $old->nextEnemy;
        $next->nextShot = $old->nextShot;
        $next->nextDrop = $old->nextDrop;
        if ($old->bombMode) {
            $next->bombActiveUntil = max(0, $old->bombActiveUntil - $old->tick);
            $next->bombCooldownUntil = max(0, $old->bombCooldownUntil - $old->tick);
            $next->lastBomb = max(-999, $old->lastBomb - $old->tick);
            $next->bombX = $old->bombX;
            $next->bombY = $old->bombY;
        }
        $next->recovery = $old->recovery; // player-recovery-v12.js transfer()
        $this->sim = $next;
        $this->stats = &$this->sim->stats;
        $this->phaseIndex = $index;
    }
}

/* ---------------------------------------------------------------------------
 * Campaign flow around the stage: the v12 Session wrapper for stage 1 only.
 * Mirrors feedback-flow-v12.js prepareFlow()/Session.step() + flow-v1.js.
 * ------------------------------------------------------------------------- */
final class DanmakuCampaignStage1Run {
    public string $rule;
    public string $campaignRule;
    public string $difficulty;
    public DanmakuCampaignStage1Stage $stage;
    public int $tick = 0;
    public string $state = 'playing';
    public string $status = 'playing';
    public int $handoffAge = 0;
    public ?array $departure = null;
    public bool $pendingDeath = false;
    public bool $finished = false;
    public int $clearTick = 0;
    public ?array $row = null;
    public array $events = [];

    public function __construct(array $rules, string $campaignRule) {
        $entry = DanmakuCampaignStage1Rules::resolve($campaignRule);
        $this->rule = $entry['stage'];
        $this->campaignRule = $campaignRule;
        $this->difficulty = $entry['difficulty'];
        $this->stage = new DanmakuCampaignStage1Stage($rules, false, $entry['stage']);
        // mob-feedback-v2.js (the easy flow's base) patches stage 1 mob durability for
        // EVERY difficulty before the first step; difficulty-flow-v11.js repeats it for
        // normal/hard. Both use the same [1,128,450], so one unconditional patch matches.
        $this->stage->rules = DanmakuCampaignStage1Rules::mobDurability($this->stage->rules);
        $this->stage->sim->rules = DanmakuCampaignStage1Rules::mobDurability($this->stage->sim->rules);
        $this->stage->rules = DanmakuCampaignStage1Rules::eliteStay($this->stage->rules, 1);
        $this->stage->sim->rules = DanmakuCampaignStage1Rules::eliteStay($this->stage->sim->rules, 1);
    }

    public function step(array $input): string {
        DanmakuP0Sim::validateInput($input, $this->stage->sim->rules);
        if ($this->state === 'handoff' && $this->status === 'playing') {
            $this->advanceRecovery();
            $recovery = $this->stage->sim->recovery;
            if ($recovery !== null && $recovery['returned'] && $this->departure !== null) {
                $this->departure['player']['x'] = $this->stage->sim->player['x'];
                $this->departure['player']['y'] = $this->stage->sim->player['y'];
            }
        }
        if ($this->status !== 'playing') return $this->status;
        $this->tick++;
        if ($this->state === 'handoff') {
            if (++$this->handoffAge >= DanmakuCampaignStage1Rules::HANDOFF_TICKS) $this->finishHandoff();
            return $this->status;
        }
        $result = $this->stageStep($input);
        if ($result === 'clear') {
            $this->archive();
            $this->departure = $this->arrival();
            $this->state = 'handoff';
            $this->handoffAge = 0;
        } elseif ($result === 'dead' || $result === 'timeout') {
            $this->state = 'over';
            $this->status = $result;
            $this->events[] = ['type' => 'failed', 'stage' => 1, 'tick' => $this->tick, 'status' => $result];
        }
        return $this->status;
    }

    /* feedback-flow-v12.js prepareFlow(): f.step wrapper. */
    private function stageStep(array $input): string {
        $stage = $this->stage;
        DanmakuP0Sim::validateInput($input, $stage->sim->rules);
        if ($this->pendingDeath) {
            $stage->tick++;
            $this->advanceRecovery();
            $recovery = $stage->sim->recovery;
            if ($recovery !== null && $recovery['age'] >= DanmakuCampaignStage1Rules::RECOVERY_DELAY) {
                $stage->status = 'dead';
                $stage->stage = 'over';
                $this->pendingDeath = false;
                return 'dead';
            }
            return 'playing';
        }
        if ($stage->status !== 'playing') return $stage->step($input);
        $this->advanceRecovery();
        $before = $stage->stats['hitsTaken'];
        $hidden = $this->recoveryHidden();
        $stage->sim->fireSuppressed = $hidden;
        $result = $stage->step($hidden ? ['dx' => 0, 'dy' => 0, 'flags' => $input['flags'] & 1] : $input);
        $stage->sim->fireSuppressed = false;
        if ($stage->stats['hitsTaken'] > $before) {
            $recovery = $this->beginRecovery();
            if ($recovery['terminal']) {
                $this->pendingDeath = true;
                $stage->status = 'playing';
                $stage->stage = 'death-ending';
                return 'playing';
            }
        }
        return $result;
    }

    /* player-recovery-v12.js hidden() */
    private function recoveryHidden(): bool {
        $recovery = $this->stage->sim->recovery;
        return $recovery !== null && ($recovery['terminal'] || $recovery['age'] < DanmakuCampaignStage1Rules::RECOVERY_DELAY);
    }

    /* player-recovery-v12.js begin() */
    private function beginRecovery(): array {
        $sim = $this->stage->sim;
        $sim->shots = [];
        $sim->recovery = ['x' => $sim->player['x'], 'y' => $sim->player['y'], 'age' => 0, 'returned' => false,
            'terminal' => $sim->player['lives'] <= 0, 'cleared' => 0];
        if ($sim->player['lives'] > 0) {
            $sim->player['invulUntil'] = max($sim->player['invulUntil'],
                $sim->tick + DanmakuCampaignStage1Rules::RECOVERY_DELAY + DanmakuCampaignStage1Rules::RECOVERY_PROTECT);
        }
        return $sim->recovery;
    }

    /* player-recovery-v12.js advance() */
    private function advanceRecovery(): void {
        $sim = $this->stage->sim;
        if ($sim->recovery === null) return;
        $recovery = &$sim->recovery;
        $recovery['age']++;
        if (!$recovery['terminal'] && !$recovery['returned'] && $recovery['age'] >= DanmakuCampaignStage1Rules::RECOVERY_DELAY) {
            $recovery['returned'] = true;
            $player = &$sim->player;
            $player['x'] = $player['px'] = $sim->rules['player']['startX'] * 64;
            $player['y'] = $player['py'] = $sim->rules['player']['startY'] * 64;
            $before = count($sim->enemies);
            $keep = [];
            $clear = DanmakuCampaignStage1Rules::RECOVERY_CLEAR * 64;
            foreach ($sim->enemies as $enemy) {
                $dx = $enemy[1] - $player['x'];
                $dy = $enemy[2] - $player['y'];
                if ($dx * $dx + $dy * $dy > $clear * $clear) $keep[] = $enemy;
            }
            $sim->enemies = $keep;
            $recovery['cleared'] += $before - count($keep);
            unset($player);
        }
        if (!$recovery['terminal'] && $recovery['age'] > DanmakuCampaignStage1Rules::RECOVERY_DELAY
            + DanmakuCampaignStage1Rules::RECOVERY_PROTECT + 24) {
            $sim->recovery = null;
        }
        unset($recovery);
    }

    /* flow-v1.js arrival() */
    public function arrival(): array {
        $sim = $this->stage->sim;
        return ['player' => $sim->player,
            'invul' => max(0, $sim->player['invulUntil'] - $sim->tick),
            'cooldown' => max(0, $sim->bombCooldownUntil - $sim->tick)];
    }

    /* flow-v1.js archive()/row() */
    private function archive(): void {
        if ($this->row !== null) return;
        $sim = $this->stage->sim;
        $this->row = ['stage' => 1, 'name' => '星穹回廊', 'status' => $this->stage->status,
            'ticks' => $this->stage->tick, 'phaseBreaks' => $this->stage->phaseBreaks,
            'resources' => ['lives' => $sim->player['lives'], 'bombs' => $sim->player['bombs'], 'power' => $sim->player['power']],
            'stats' => $sim->stats,
            'score' => $this->stage->score()];
        $this->clearTick = $this->tick;
        $this->events[] = ['type' => 'stageComplete', 'stage' => 1, 'tick' => $this->tick];
    }

    private function finishHandoff(): void {
        $this->finished = true;
        $this->state = 'over';
        $this->status = 'clear';
    }

    public function snapshot(): array {
        return $this->stage->snapshot();
    }
}

/* ---------------------------------------------------------------------------
 * Payload decoding. Strict on purpose: a replay must be byte-exact.
 * ------------------------------------------------------------------------- */
function danmaku_campaign_stage1_decode(array $payload, array $rules): array {
    $keys = ['stage', 'v', 'rule', 'assist', 'ticks', 'input', 'score'];
    if (array_diff(array_keys($payload), $keys) || array_diff($keys, array_keys($payload))) {
        throw new DanmakuStage1Reject('format', '第一关回放字段无效');
    }
    if (($payload['stage'] ?? null) !== 1 && ($payload['stage'] ?? null) !== true) {
        throw new DanmakuStage1Reject('format', '第一关回放关卡号无效');
    }
    if (($payload['v'] ?? null) !== 1) throw new DanmakuStage1Reject('format', '第一关回放版本无效');
    if (!is_string($payload['rule'] ?? null)) throw new DanmakuStage1Reject('bad_rule', '第一关难度规则无效');
    $entry = DanmakuCampaignStage1Rules::resolve($payload['rule']);
    $assist = $payload['assist'] ?? null;
    if ($assist === true || $assist === 1) throw new DanmakuStage1Reject('assist', '第一关不接受辅助模式回放');
    if ($assist !== false && $assist !== 0) throw new DanmakuStage1Reject('assist', '第一关辅助标记无效');
    $limit = danmaku_stage01_score_limit($rules, $entry['stage']);
    if (!is_int($payload['score']) || $payload['score'] < 0 || $payload['score'] > $limit) {
        throw new DanmakuStage1Reject('score_range', '第一关回放分数超出上限');
    }
    $ticks = $payload['ticks'] ?? null;
    $input = $payload['input'] ?? null;
    $maxTicks = (int)$rules['stage01']['maxTicks'] + DanmakuCampaignStage1Rules::HANDOFF_TICKS;
    if (!is_int($ticks) || $ticks < 1 || $ticks > $maxTicks || !is_string($input)) {
        throw new DanmakuStage1Reject('ticks', '第一关回放步数无效');
    }
    if (strlen($input) % 4 !== 0 || strlen($input) > 4 * (int)ceil($ticks * 5 / 3)
        || !preg_match('/\A[A-Za-z0-9+\/]*={0,2}\z/D', $input)) {
        throw new DanmakuStage1Reject('input', '第一关回放编码无效');
    }
    $raw = base64_decode($input, true);
    if ($raw === false || strlen($raw) !== $ticks * 5 || base64_encode($raw) !== $input) {
        throw new DanmakuStage1Reject('input', '第一关回放字节长度或编码无效');
    }
    return ['entry' => $entry, 'raw' => $raw, 'ticks' => $ticks];
}

/* Compact sampled state, field order fixed by gen-fixture.mjs traceFields. */
function danmaku_campaign_stage1_trace_row(DanmakuCampaignStage1Run $run): array {
    $stage = $run->stage;
    $sim = $stage->sim;
    $stats = $sim->stats;
    return [$run->tick, $stage->tick, $run->state, $stage->stage, $stage->phaseIndex, $sim->hp,
        $sim->player['x'], $sim->player['y'], $sim->player['px'], $sim->player['py'],
        $sim->player['lives'], $sim->player['bombs'], $sim->player['invulUntil'],
        $stats['damage'], $stats['shotHits'], $stats['hitsTaken'], $stats['graze'], $stats['bombsUsed'],
        $stats['enemySpawned'], $stats['enemyPeak'],
        $sim->nextEnemy, $sim->nextShot, $sim->nextDrop, $sim->cursor,
        count($sim->enemies), count($sim->shots), count($sim->mobs), count($sim->drops), $sim->player['power']];
}

/* ---------------------------------------------------------------------------
 * Replay + verification. Throws DanmakuStage1Reject on every rejection.
 * ------------------------------------------------------------------------- */
function danmaku_campaign_stage1_replay(array $payload, array $rules, array $options = []): array {
    $decoded = danmaku_campaign_stage1_decode($payload, $rules);
    $run = new DanmakuCampaignStage1Run($rules, $payload['rule']);
    $raw = $decoded['raw'];
    $ticks = $decoded['ticks'];
    $wantTrace = !empty($options['trace']);
    $trace = [];
    $lastKey = null;
    for ($i = 0, $length = strlen($raw); $i < $length; $i += 5) {
        if ($run->finished) throw new DanmakuStage1Reject('appended', '第一关结束后仍有追加输入');
        $dx = ord($raw[$i]) + (ord($raw[$i + 1]) << 8);
        $dy = ord($raw[$i + 2]) + (ord($raw[$i + 3]) << 8);
        $record = [
            'dx' => $dx >= 32768 ? $dx - 65536 : $dx,
            'dy' => $dy >= 32768 ? $dy - 65536 : $dy,
            'flags' => ord($raw[$i + 4]),
        ];
        try {
            $run->step($record);
        } catch (DanmakuStage1Reject $error) {
            throw $error;
        } catch (RuntimeException $error) {
            throw new DanmakuStage1Reject('input', $error->getMessage());
        }
        if ($wantTrace && !$run->finished) {
            $key = $run->stage->stage . '|' . $run->stage->phaseIndex . '|' . $run->state;
            if ($run->tick % 60 === 0 || $key !== $lastKey) {
                $trace[] = danmaku_campaign_stage1_trace_row($run);
                $lastKey = $key;
            }
        }
    }
    if ($run->row === null) {
        throw new DanmakuStage1Reject('unfinished', '第一关尚未自然结束');
    }
    $score = $run->row['score']['total'];
    if ($score !== $payload['score']) {
        throw new DanmakuStage1Reject('score_mismatch', '第一关重算分数不符');
    }
    $result = [
        'ok' => true,
        'score' => $score,
        'minms' => (int)ceil($ticks * 1000 / 60),
        'status' => 'clear',
        'rule' => $payload['rule'],
        'difficulty' => $decoded['entry']['difficulty'],
        'ticks' => $ticks,
        'clearTick' => $run->clearTick,
        'handoffTicks' => $run->clearTick > 0 ? $ticks - $run->clearTick : 0,
        'stage' => $run->row,
        'snapshot' => $run->snapshot(),
        'arrival' => $run->arrival(),
    ];
    if ($wantTrace) $result['trace'] = $trace;
    return $result;
}

/* Contract entry point: never throws. */
function danmaku_campaign_stage1_verify(array $payload, array $rules): array {
    try {
        return danmaku_campaign_stage1_replay($payload, $rules);
    } catch (DanmakuStage1Reject $error) {
        return ['ok' => false, 'code' => $error->reason, 'error' => $error->getMessage()];
    } catch (Throwable $error) {
        return ['ok' => false, 'code' => 'internal', 'error' => $error->getMessage()];
    }
}
