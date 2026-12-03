<?php
/* (C) 2026 Carinoasd. Cloud Rift server replay: 小典 / Codex. */
declare(strict_types=1);
if (!defined('IN_DISCUZ')) exit('Access Denied');

class DanmakuRecoverySim extends DanmakuCampaignStage1Sim {
    public function hidden(): bool {
        return $this->recovery !== null && ($this->recovery['terminal'] || $this->recovery['age'] < 36);
    }

    public function advanceRecovery(): void {
        if ($this->recovery === null) return;
        $recovery = &$this->recovery;
        $recovery['age']++;
        if (!$recovery['terminal'] && !$recovery['returned'] && $recovery['age'] >= 36) {
            $recovery['returned'] = true;
            $p = &$this->player;
            $p['x'] = $p['px'] = $this->rules['player']['startX'] * 64;
            $p['y'] = $p['py'] = $this->rules['player']['startY'] * 64;
            $before = count($this->enemies);
            $this->enemies = array_values(array_filter($this->enemies, static function (array $bullet) use ($p): bool {
                return ($bullet[1] - $p['x']) ** 2 + ($bullet[2] - $p['y']) ** 2 > (72 * 64) ** 2;
            }));
            $recovery['cleared'] += $before - count($this->enemies);
        }
        if (!$recovery['terminal'] && $recovery['age'] > 300) $this->recovery = null;
    }

    public function step(array $input, bool $validated = false): string {
        $lives = $this->player['lives'];
        $this->fireSuppressed = $this->hidden();
        $result = parent::step($input, $validated);
        if ($this->player['lives'] < $lives) {
            $this->shots = [];
            $this->recovery = ['x' => $this->player['x'], 'y' => $this->player['y'], 'age' => 0,
                'returned' => false, 'terminal' => $this->player['lives'] <= 0, 'cleared' => 0];
            if (!$this->recovery['terminal']) {
                $this->player['invulUntil'] = max($this->player['invulUntil'], $this->tick + 276);
            }
        } else {
            $this->advanceRecovery();
        }
        return $result;
    }

    public function hold(array $input): void {
        $p = &$this->player;
        $bounds = $this->rules['field']['playerBounds'];
        $p['px'] = $p['x'];
        $p['py'] = $p['y'];
        if (!$this->hidden()) {
            $p['x'] = max($bounds['minX'] * 64, min($bounds['maxX'] * 64, $p['x'] + $input['dx']));
            $p['y'] = max($bounds['minY'] * 64, min($bounds['maxY'] * 64, $p['y'] + $input['dy']));
        }
        $p['invulUntil'] = max($this->tick, $p['invulUntil'] - 1);
        $this->bombCooldownUntil = max($this->tick, $this->bombCooldownUntil - 1);
        $this->advanceRecovery();
    }
}

final class DanmakuRiftSim extends DanmakuRecoverySim {
    private const Q = 64;
    private array $profile;
    private string $difficulty;
    private ?array $aimed = null;

    public function __construct(array $base, int $phase, string $difficulty, array $profile) {
        $this->profile = $profile;
        $this->difficulty = $difficulty;
        $base['limits']['enemySpawnCap'] = $profile['enemySpawnCap'];
        if ($phase < 0) {
            $base['stage01'] = array_replace($base['stage01'], $profile['wave']);
            $base['collect08']['extraPowerIds'] = [];
        } else {
            $base['boss']['phaseHP'] = $profile['hp'];
        }
        parent::__construct($base, $phase, false, DanmakuStage01::CORNER_RULE);
    }

    private static function rounded(float $number): int {
        return (int)floor($number + .5);
    }

    private function place(array &$mob, int $age): void {
        if ($mob['type'] === 0) {
            $dive = min(1, $age / 108);
            $climb = max(0, $age - 108) / 74;
            $x = $mob['lane'] + $mob['drift'] * (62 * $dive + 143 * $climb * $climb);
            $y = -32 + 239 * $dive * (.48 + .52 * $dive) - 263 * $climb * $climb;
        } elseif ($mob['type'] === 1) {
            $x = $mob['lane'];
            $y = -32 + min(1, $age / 58) * (32 + $mob['height']) - max(0, $age - 215) * 4;
        } else {
            $x = $mob['lane'] + sin($age / 82) * 23;
            $y = -41 + min(1, $age / 82) * 187 - max(0, $age - 745) * 3.35;
        }
        $mob['x'] = self::rounded($x * self::Q);
        $mob['y'] = self::rounded($y * self::Q);
    }

    private function needle(array $mob, int $shift, int $speed, int $ttl, bool $reverse): void {
        $x = $mob['x'] + ($shift - 10) * self::Q;
        $y = $mob['y'] - 6 * self::Q;
        $this->spawn($x, $y, 128, $speed, 5, $ttl, 1);
        $bullet = &$this->enemies[array_key_last($this->enemies)];
        $bullet['foldY'] = $y + $mob['depth'] * self::Q;
        $bullet['foldDx'] = $mob['bend'] * 67;
        if ($reverse) $bullet['returnY'] = $bullet['foldY'] + 96 * self::Q;
    }

    private function attack(array $mob, int $age): void {
        $easy = $this->difficulty === 'easy';
        $hard = $this->difficulty === 'hard';
        [$x, $y] = [$mob['x'], $mob['y']];
        if ($mob['type'] === 0) {
            if ($easy && ($age === 81 || $age === 90)) {
                $this->spawn($x, $y, 128 - $mob['drift'] * 7, 166, 4, 197, 0);
            } elseif (!$easy && !empty($mob['rush']) && ($age === 57 || $age === 75)) {
                $angle = 128 - $mob['drift'] * ($age === 57 ? 20 : 29);
                foreach ($hard ? [-9, 9] : [0] as $spread) $this->spawn($x, $y, $angle + $spread, $hard ? 192 : 178, 4, 250, 0);
            } elseif (!$easy && empty($mob['rush']) && ($age === 82 || $age === 94)) {
                $this->spawn($x, $y, 128 + $mob['drift'] * ($age === 82 ? 9 : 19), $hard ? 182 : 170, 4, 205, 0);
            }
            return;
        }
        if ($mob['type'] === 2) {
            if ($easy && $age >= 132 && $age < 600 && in_array($age % 120, [54, 64, 74], true)) {
                foreach ([-28, 0, 28] as $shift) $this->spawn($x + $shift * self::Q, $y, 128, 182, 5, 210, 2);
            } elseif (!$easy && $age < 650 && in_array($age % 132, [54, 66, 78, 90], true)) {
                $angles = $hard ? [103, 115, 128, 141, 153] : [110, 119, 128, 137, 146];
                foreach ($angles as $i => $angle) $this->spawn($x + ($i - 2) * 12 * self::Q, $y, $angle, $hard ? 192 : 183, 5, 224, 2);
            }
            return;
        }
        $rush = !empty($mob['rush']);
        $starts = $easy ? [112, 183] : ($rush ? ($hard ? [60, 132] : [67, 147]) : ($hard ? [96, 173] : [105, 181]));
        $spacing = $rush && $hard ? 6 : 7;
        $count = $rush ? ($hard ? 6 : 5) : 4;
        foreach ($starts as $round => $start) {
            $offset = $age - $start;
            if ($offset < 0 || $offset >= $spacing * $count || $offset % $spacing !== 0) continue;
            $this->needle($mob, $hard ? intdiv($offset, $spacing) * 3 : 0, $easy ? 171 : ($hard ? 182 : 173),
                $easy ? 242 : 282, $hard && $round === 1);
        }
    }

    private function flight(): void {
        $wave = $this->rules['stage01'];
        $schedule = $wave['schedule'];
        while (isset($schedule[$this->cursor]) && $schedule[$this->cursor]['at'] <= $this->tick) {
            $mob = $schedule[$this->cursor++];
            $mob['born'] = $mob['at'];
            $mob['hp'] = $wave['types'][$mob['type']]['hp'];
            $this->place($mob, 0);
            $this->mobs[] = $mob;
            $this->stats['mobSpawned']++;
        }
        $this->mobs = array_values(array_filter($this->mobs, fn(array $mob): bool =>
            $this->tick - $mob['born'] < $wave['types'][$mob['type']]['life'] && $mob['hp'] > 0));
        $count = count($this->mobs);
        if ($count > $wave['mobCap']) throw new RuntimeException('云渊断层小怪超过上限');
        $this->stats['mobPeak'] = max($this->stats['mobPeak'], $count);
        foreach ($this->mobs as &$mob) {
            $mob['px'] = $mob['x'];
            $mob['py'] = $mob['y'];
            $age = $this->tick - $mob['born'];
            $this->place($mob, $age);
            $this->attack($mob, $age);
        }
        unset($mob);
    }

    private function easyBoss(): void {
        $period = [142, 188, 156][$this->index];
        $t = $this->tick % $period;
        $round = intdiv($this->tick, $period);
        $direction = $round % 2 ? -1 : 1;
        $y = $this->boss['y'] - 4 * self::Q;
        if ($this->index === 0 && $t >= 51 && $t <= 76 && ($t - 51) % 8 === 0) {
            foreach ([-26, 0, 26] as $offset) {
                $this->spawn($this->boss['x'] + (27 + $offset) * self::Q, $y, 128, 173, 5, 328, 1);
                $bullet = &$this->enemies[array_key_last($this->enemies)];
                $bullet['foldY'] = 205 * self::Q;
                $bullet['foldDx'] = $direction * 105;
                unset($bullet);
            }
        } elseif ($this->index === 1) {
            foreach ([[54, $direction], [110, -$direction]] as [$at, $side]) {
                if ($t !== $at && $t !== $at + 14) continue;
                for ($spread = -33; $spread <= 33; $spread += 11) {
                    $this->spawn($this->boss['x'] + $side * 39 * self::Q, $y, 128 - $side * 13 + $spread,
                        $t === $at ? 181 : 155, 5, 350, 3);
                }
            }
        } elseif ($this->index === 2 && ($t === 53 || $t === 84)) {
            $gap = [6, 9, 11, 8][$round % 4];
            for ($slot = 0; $slot < 17; $slot++) {
                if (abs($slot - $gap) > 2) $this->spawn($this->boss['x'] + 26 * self::Q, $y, 64 + $slot * 8, $t === 84 ? 171 : 180, 5, 375, 4);
            }
        }
    }

    private function direction(int $dx, int $dy): int {
        $angle = 128;
        $best = PHP_INT_MIN;
        foreach ($this->rules['directionVectors'] as $index => [$x, $y]) {
            $dot = $dx * $x + $dy * $y;
            if ($dot > $best) {
                $best = $dot;
                $angle = $index;
            }
        }
        return $angle;
    }

    private function layeredBoss(): void {
        $hard = $this->difficulty === 'hard';
        $plan = $this->profile['plans'][$this->index];
        $round = intdiv($this->tick, $plan['period']);
        $clock = $this->tick % $plan['period'];
        $flip = $round % 2 !== 0;
        foreach ($plan['events'] as $index => $row) {
            $offset = $clock - $row['at'];
            $beats = $row['beats'];
            if ($offset < -38 || $offset > $beats[count($beats) - 1]) continue;
            $pulse = array_search($offset, $beats, true);
            $x = isset($row['x']) && $flip ? 480 - $row['x'] : ($row['x'] ?? 0);
            $id = $round * count($plan['events']) + $index;
            if (!empty($row['aim']) && ($this->aimed['id'] ?? null) !== $id) {
                $aim = $this->direction($this->player['x'] - $x * self::Q, $this->player['y'] - 120 * self::Q);
                $this->aimed = ['id' => $id, 'angle' => max(52, min(204, $aim))];
            }
            if ($pulse === false) continue;
            if ($this->index === 0) {
                foreach ($row['lanes'] as [$lane, $bend]) {
                    $drift = isset($row['drift']) ? $row['drift'][$round % count($row['drift'])] : 0;
                    $center = $flip ? 480 - $lane - $drift : $lane + $drift;
                    foreach ($row['rails'] as $rail) {
                        $speed = self::rounded(($hard ? 186 : 178) + $offset / 2 - $rail);
                        $this->spawn(($center + $rail) * self::Q, 96 * self::Q, 128, $speed, 5, 335, 1);
                        $bullet = &$this->enemies[array_key_last($this->enemies)];
                        $bullet['foldY'] = $row['height'] * self::Q;
                        $bullet['foldDx'] = $bend * ($flip ? -1 : 1) * ($hard ? 109 : 91);
                        if (isset($row['reverse'])) $bullet['returnY'] = $row['reverse'] * self::Q;
                        unset($bullet);
                    }
                }
            } elseif ($this->index === 1) {
                $spread = $row['spread'] ?? 18;
                $aim = $this->aimed['angle'] ?? 128;
                [$lo, $hi] = $row['angles'] ?? [$aim - $spread, $aim + $spread];
                if (isset($row['sway'])) {
                    $shift = $row['sway'][($round + $pulse) % count($row['sway'])];
                    $lo += $shift;
                    $hi += $shift;
                }
                if (isset($row['angles']) && $x !== $row['x']) [$lo, $hi] = [256 - $hi, 256 - $lo];
                for ($slot = 0; $slot < $row['count']; $slot++) {
                    $angle = self::rounded($lo + ($hi - $lo) * $slot / ($row['count'] - 1));
                    $this->spawn($x * self::Q, 120 * self::Q, $angle, $row['speeds'][$pulse], 5, 348, 3);
                }
            } else {
                $route = $this->profile['gateRoute'];
                $gate = $route[($round + $row['windowOffset']) % count($route)];
                $targets = [];
                for ($target = $gate - $row['width']; $target >= 6; $target -= $row['step']) $targets[] = $target;
                for ($target = $gate + $row['width']; $target <= 474; $target += $row['step']) $targets[] = $target;
                foreach ($targets as $target) {
                    $angle = $this->direction(($target - $x) * self::Q, 402 * self::Q);
                    $this->spawn($x * self::Q, 120 * self::Q, $angle, ($hard ? 196 : 184) + ($offset ? -9 : 0), 5, 352, 4);
                    $bullet = &$this->enemies[array_key_last($this->enemies)];
                    $bullet[3] = self::rounded($bullet[4] * ($target - $x) / 402);
                    unset($bullet);
                }
            }
        }
    }

    public function pattern(): void {
        if ($this->index < 0) {
            $this->flight();
        } else {
            $easy = $this->difficulty === 'easy';
            $amplitude = $this->index === 2 ? ($easy ? 36 : 42) : ($easy ? 67 : 66);
            $this->boss['x'] = self::rounded((240 + $amplitude * sin($this->tick / 116)) * self::Q);
            if ($easy) $this->easyBoss();
            else $this->layeredBoss();
        }
        foreach ($this->enemies as &$bullet) {
            if (isset($bullet['foldY']) && empty($bullet['folded']) && $bullet[2] >= $bullet['foldY']) {
                $bullet[3] += $bullet['foldDx'];
                $bullet['folded'] = true;
            }
            if (!empty($bullet['folded']) && isset($bullet['returnY']) && empty($bullet['reversed']) && $bullet[2] >= $bullet['returnY']) {
                $bullet[3] -= 2 * $bullet['foldDx'];
                $bullet['reversed'] = true;
            }
        }
        unset($bullet);
    }
}

final class DanmakuRiftFlow {
    public DanmakuRiftSim $sim;
    public int $phaseBreaks = 0;
    public int $phase = -1;
    public int $remaining = 0;
    public string $stage = 'prelude';
    private array $profile;
    private array $base;
    private string $difficulty;

    public function __construct(array $base, string $difficulty) {
        static $profiles;
        $profiles ??= json_decode(file_get_contents(__DIR__ . '/rift-rules.json'), true, 512, JSON_THROW_ON_ERROR);
        $this->base = $base;
        $this->difficulty = $difficulty;
        $this->profile = $profiles[$difficulty];
        $this->sim = new DanmakuRiftSim($base, -1, $difficulty, $this->profile);
    }

    private function openBoss(int $phase): void {
        $old = $this->sim;
        $next = new DanmakuRiftSim($this->base, $phase, $this->difficulty, $this->profile);
        foreach ($old->drops as $drop) $old->collect($drop);
        danmaku_copy_arrival($old, $next, 0);
        $next->stats = $old->stats;
        $this->sim = $next;
        $this->phase = $phase;
        $this->stage = $phase === 0 ? 'opening' : 'transition';
        $this->remaining = $next->rules['clock'][$phase === 0 ? 'introTicks' : 'transitionTicks'];
    }

    public function step(array $input): string {
        $sim = $this->sim;
        if ($this->stage === 'rescue') return --$this->remaining === 0 ? 'clear' : 'playing';
        if (in_array($this->stage, ['opening', 'transition', 'arrival'], true)) {
            $sim->hold($input);
            if (--$this->remaining === 0) {
                if ($this->stage === 'arrival') $this->openBoss(0);
                else $this->stage = 'active';
            }
            return 'playing';
        }
        $result = $sim->step($input, true);
        if ($result === 'prelude_clear') {
            $sim->shots = $sim->enemies = $sim->mobs = [];
            $this->stage = 'arrival';
            $this->remaining = 48;
        } elseif ($result === 'phase_clear') {
            $this->phaseBreaks++;
            if ($this->phase < 2) $this->openBoss($this->phase + 1);
            else {
                $sim->shots = $sim->enemies = [];
                $this->stage = 'rescue';
                $this->remaining = 152;
            }
        } elseif ($result === 'dead' || $result === 'timeout') {
            return $result;
        }
        return 'playing';
    }
}
