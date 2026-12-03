<?php
/* (C) 2026 Carinoasd. Pure PHP campaign replay and score rewards: 小典 / Codex. */
declare(strict_types=1);
if (!defined('IN_DISCUZ')) exit('Access Denied');
require_once __DIR__ . '/stage1.php';
require_once __DIR__ . '/stage2.php';
require_once __DIR__ . '/rift.php';
require_once __DIR__ . '/dawn.php';

function danmaku_copy_arrival(DanmakuStage01Sim $old, DanmakuStage01Sim $next, int $elapsed): void {
    $next->player = $old->player;
    $next->player['px'] = $next->player['x'];
    $next->player['py'] = $next->player['y'];
    $next->player['invulUntil'] = max(0, $old->player['invulUntil'] - $old->tick - $elapsed);
    $next->bombCooldownUntil = max(0, $old->bombCooldownUntil - $old->tick - $elapsed);
    $next->recovery = $old->recovery;
}

final class DanmakuForumReplay {
    public int $number = 1;
    public int $tick = 0;
    public string $status = 'playing';
    public DanmakuCampaignStage1Run $first;
    public ?DanmakuStage02Flow $second = null;
    public ?DanmakuRiftFlow $third = null;
    public ?DanmakuDawnFlow $fourth = null;
    private array $finished = [];
    private array $rewards = ['bomb' => false, 'life' => false, 'rift' => false];
    private int $priorProgress = 0;
    private array $rules;
    private string $difficulty;
    private int $version;

    public function __construct(array $rules, string $difficulty, int $version) {
        if ($version === 5) {
            $rules['stage01']['bomb']['stockCap'] = 5;
            $rules['hard03']['bossRevision'] = 4;
        }
        $this->rules = $rules;
        $this->difficulty = $difficulty;
        $this->version = $version;
        $this->first = new DanmakuCampaignStage1Run($rules, DanmakuCampaignStage1Rules::TABLE[$difficulty]['rule']);
    }

    public function sim(): DanmakuStage01Sim {
        if ($this->number === 1) return $this->first->stage->sim;
        if ($this->number === 2) return $this->second->sim;
        return $this->number === 3 ? $this->third->sim : $this->fourth->sim;
    }

    private function score(): array {
        if ($this->number === 1) return $this->first->row['score'] ?? $this->first->stage->score();
        if ($this->number === 2) return $this->second->score();
        $sim = $this->sim();
        $stats = $sim->stats;
        $rules = $sim->rules;
        $total = $stats['mobScore'] + $stats['pointScore'] + $stats['damage']
            + $stats['overflowScoreUnits'] * $rules['stage01']['growth']['overflowPerUnit']
            + $stats['bombOverflowTokens'] * $rules['stage01']['bomb']['overflowScore']
            + ($this->number === 3 ? $this->third->phaseBreaks : $this->fourth->phaseBreaks) * $rules['score']['phaseBreak']
            + min($stats['graze'], $rules['score']['grazeBulletCap']) * $rules['score']['grazePerBullet'];
        return ['total' => $total];
    }

    private static function progress(array $score): int {
        return $score['total'] - ($score['clear'] ?? 0) - ($score['resources'] ?? 0) - ($score['time'] ?? 0);
    }

    public function total(): int {
        return array_sum($this->finished) + $this->score()['total'];
    }

    private function grant(): void {
        if ($this->number === 1 && $this->first->state === 'handoff') return;
        $sim = $this->sim();
        $player = &$sim->player;
        if ($player['lives'] <= 0) return;
        $stageProgress = self::progress($this->score());
        $progress = $stageProgress + $this->priorProgress;
        if (!$this->rewards['bomb'] && $progress >= 70000
            && ($this->version >= 4 || $player['bombs'] < $sim->rules['stage01']['bomb']['stockCap'])) {
            $this->rewards['bomb'] = true;
            if ($this->version === 5 && $player['bombs'] >= $sim->rules['stage01']['bomb']['stockCap']) {
                $sim->stats['bombOverflowTokens']++;
            } else {
                $player['bombs']++;
            }
        }
        if (!$this->rewards['life'] && $progress >= 120000) {
            $this->rewards['life'] = true;
            $player['lives']++;
        }
        if ($this->version >= 4 && !$this->rewards['rift'] && $this->number === 3 && $stageProgress >= 15000) {
            $this->rewards['rift'] = true;
            $player['lives']++;
        }
    }

    public function step(array $input): void {
        if ($this->status !== 'playing') throw new RuntimeException('终局后有追加输入');
        $this->grant();
        $this->tick++;
        // Dialogue is auto-advanced in replay. The browser records no input during it.
        if ($this->number === 1) {
            $result = $this->first->step($input);
            if ($result === 'clear') {
                $score = $this->score();
                $this->finished[] = $score['total'];
                $this->priorProgress += self::progress($score);
                $this->second = new DanmakuStage02Flow($this->rules, 'stage', 'standard', false, null, $this->difficulty);
                $departure = $this->first->departure;
                $player = $departure['player'];
                danmaku_stage02_applyArrival($this->second, [
                    'x' => $player['x'], 'y' => $player['y'], 'lives' => $player['lives'],
                    'bombs' => $player['bombs'], 'power' => $player['power'],
                    'invul' => $departure['invul'], 'cooldown' => $departure['cooldown'],
                ]);
                $this->second->sim->recovery = $this->first->stage->sim->recovery;
                $this->number = 2;
                return;
            }
        } elseif ($this->number === 2) {
            $result = $this->second->step($input);
            if ($result === 'clear') {
                $score = $this->score();
                $this->finished[] = $score['total'];
                $this->priorProgress += self::progress($score);
                $this->third = new DanmakuRiftFlow($this->rules, $this->difficulty);
                danmaku_copy_arrival($this->second->sim, $this->third->sim, 0);
                $this->number = 3;
                return;
            }
        } elseif ($this->number === 3) {
            $result = $this->third->step($input);
            if ($result === 'clear' && $this->version === 5) {
                $score = $this->score();
                $this->finished[] = $score['total'];
                $this->priorProgress += self::progress($score);
                $this->fourth = new DanmakuDawnFlow($this->rules, $this->difficulty);
                danmaku_copy_arrival($this->third->sim, $this->fourth->sim, 0);
                $this->number = 4;
                return;
            }
        } else {
            $result = $this->fourth->step($input);
        }
        $this->status = $result;
    }
}

function danmaku_campaign_php_verify(array $payload, $postedScore, string $difficulty): array {
    $failed = ['ok' => 0, 'reason' => '回放校验未通过'];
    $keys = ['version', 'difficulty', 'story', 'ticks', 'input', 'outcome', 'score'];
    if (count($payload) !== count($keys) || array_diff(array_keys($payload), $keys)
        || !in_array($payload['version'], [3, 4, 5], true) || ($payload['difficulty'] ?? '') !== $difficulty
        || !is_bool($payload['story'] ?? null) || !in_array($payload['outcome'] ?? '', ['clear', 'dead', 'timeout'], true)
        || !is_int($payload['score'] ?? null) || $payload['score'] < 0
        || (!is_int($postedScore) && !is_string($postedScore)) || (string)$payload['score'] !== (string)$postedScore) return $failed;

    try {
        $rules = danmaku_campaign_v14_rules();
        $inputs = danmaku_decode_stream($payload['ticks'], $payload['input'], $rules, $payload['version'] === 5 ? 75000 : 65000);
        $replay = new DanmakuForumReplay($rules, $difficulty, $payload['version']);
        foreach ($inputs as $input) $replay->step($input);
        if ($replay->status !== $payload['outcome'] || $replay->total() !== $payload['score']) return $failed;
        return ['ok' => 1, 'score' => $payload['score'], 'minms' => intdiv($replay->tick * 1000 + 59, 60)];
    } catch (Throwable $error) {
        return $failed;
    }
}
