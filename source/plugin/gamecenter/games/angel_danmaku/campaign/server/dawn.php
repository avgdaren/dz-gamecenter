<?php
/* (C) 2026 Carinoasd. Dawn Altar deterministic forum replay: 小典 / Codex. */
declare(strict_types=1);
if (!defined('IN_DISCUZ')) exit('Access Denied');

final class DanmakuDawnSim extends DanmakuRecoverySim {
    private array $level;
    private array $dawn;
    private int $startX;

    public function __construct(array $base, array $dawn, array $level, int $phase, int $startX) {
        $this->level = $level;
        $this->dawn = $dawn;
        $this->startX = $startX;
        if (!empty($level['cap'])) $base['limits']['enemySpawnCap'] = $level['cap'];
        if ($phase < 0) {
            $base['collect08']['extraPowerIds'] = [];
            $base['stage01']['schedule'] = $level['schedule'];
            $base['stage01']['preludeTicks'] = $dawn['flightEnd'];
            $base['stage01']['gatherTick'] = $dawn['gather'];
            foreach ($base['stage01']['types'] as $i => &$type) {
                $type['hp'] = [1, 128, 450][$i];
                $type['life'] = [192, 288, 602][$i];
            }
            unset($type);
        } else {
            $base['boss']['centerY'] = 148;
            $base['boss']['phaseHP'] = $level['health'];
        }
        parent::__construct($base, $phase, false, DanmakuStage01::CORNER_RULE);
        if ($phase >= 0) {
            $this->boss['x'] = $this->boss['px'] = $startX;
            $this->boss['y'] = $this->boss['py'] = 148 * 64;
        }
    }

    private static function rounded(float $value): int {
        return (int)floor($value + .5);
    }

    private function place(array &$mob, int $age): void {
        $light = $mob['type'] === 0;
        $guard = $mob['type'] === 2;
        $entry = min(1, $age / ($light ? 94 : ($guard ? 68 : 59)));
        $leaving = $light ? 105 : ($guard ? 505 : 240);
        $exit = max(0, $age - $leaving) / ($this->rules['stage01']['types'][$mob['type']]['life'] - $leaving);
        $x = $mob['lane'] + $mob['drift'] * ($light ? $entry * $mob['sweep'] + $exit ** 2 * 135 : sin($age / 64) * ($guard ? 29 : 23));
        $y = -28 + ($light ? 226 * $entry ** 1.35 : ($guard ? 194 : 152) * (1 - (1 - $entry) ** 2)) - $exit ** 2 * 284;
        $mob['x'] = self::rounded($x * 64);
        $mob['y'] = self::rounded($y * 64);
    }

    private function attack(array &$mob): void {
        $type = $mob['type'];
        [$x, $y] = [$mob['x'], $mob['y']];
        if ($type === 1 && in_array($this->tick + 40, $mob['casts'], true)) {
            $angle = atan2(max(64, $this->player['y'] - $y), $this->player['x'] - $x);
            $mob['aim'] = max(67, min(189, self::rounded($angle * 256 / M_PI)));
        }
        $beat = array_search($this->tick, $mob['casts'], true);
        if ($beat === false) return;
        if ($type === 0) {
            $this->spawn($x, $y, 128 - $mob['drift'] * 13, 167, 4, 240, $mob['drift'] === 1 ? 0 : 1);
        } elseif ($type === 1) {
            foreach ($this->level['escort'] as $offset) $this->spawn($x, $y, $mob['aim'] + $offset, 162, 4, 260, 2);
        } else {
            foreach ($beat % 2 ? [-32, 12, 43] : [-43, -12, 32] as $shift) {
                foreach ([-7, 7] as $skew) $this->spawn($x + $shift * 64, $y, 128 + $beat % 2 * 8 + $skew, 175, 5, 265, 3);
            }
        }
    }

    private function flight(): void {
        $wave = $this->rules['stage01'];
        $schedule = $wave['schedule'];
        while (isset($schedule[$this->cursor]) && $schedule[$this->cursor]['at'] <= $this->tick) {
            $mob = $schedule[$this->cursor++];
            $mob['born'] = $mob['at'];
            $mob['aim'] = 128;
            $mob['hp'] = $wave['types'][$mob['type']]['hp'];
            $this->place($mob, 0);
            $this->mobs[] = $mob;
            $this->stats['mobSpawned']++;
        }
        $this->mobs = array_values(array_filter($this->mobs, fn(array $mob): bool =>
            $this->tick - $mob['born'] < $wave['types'][$mob['type']]['life'] && $mob['hp'] > 0));
        $count = count($this->mobs);
        if ($count > $this->level['mobCap']) throw new RuntimeException('破晓祭台小怪超过上限');
        $this->stats['mobPeak'] = max($this->stats['mobPeak'], $count);
        foreach ($this->mobs as &$mob) {
            $mob['px'] = $mob['x'];
            $mob['py'] = $mob['y'];
            $this->place($mob, $this->tick - $mob['born']);
            $this->attack($mob);
        }
        unset($mob);
        if ($this->tick === $this->dawn['gather']) $this->enemies = $this->mobs = [];
    }

    private function ring(array $cue): void {
        $slots = $cue['slots'] ?? 25;
        for ($slot = 0; $slot < $slots; $slot++) {
            $angle = self::rounded($slot * 512 / $slots);
            if (abs(($angle - $cue['gate'] + 768) % 512 - 256) <= ($cue['gap'] ?? 44)) continue;
            [$dx, $dy] = $this->rules['directionVectors'][$angle];
            $this->spawn(self::rounded(($cue['x'] + $cue['radius'] * $dx / 1024) * 64),
                self::rounded(($cue['y'] + $cue['radius'] * $dy / 1024) * 64),
                $angle, $cue['expansion'], 4, 362, $cue['tone']);
            $this->enemies[array_key_last($this->enemies)][4] += $cue['fall'];
        }
    }

    public function pattern(): void {
        if ($this->index < 0) {
            $this->flight();
            return;
        }
        $amplitude = [44, 58, 32][$this->index];
        $target = (240 + $amplitude * sin($this->tick / 146)) * 64;
        $blend = min(1, $this->tick / 74);
        $this->boss['x'] = self::rounded($this->startX * (1 - $blend) + $target * $blend);
        $attacks = $this->level['attacks'][$this->index];
        while (($attacks[$this->cursor]['fire'] ?? null) === $this->tick) {
            $cue = $attacks[$this->cursor++];
            if ($cue['kind'] === 'ring') {
                $this->ring($cue);
            } elseif ($cue['kind'] === 'fan') {
                foreach ($cue['offsets'] ?? $this->dawn['fanOffsets'] as $offset) {
                    $speed = $cue['speed'] ?? ($cue['tone'] === 0 ? 185 : 166) + intdiv(36 - abs($offset), 3);
                    $this->spawn($cue['x'] * 64, $cue['y'] * 64, $cue['angle'] + $offset, $speed, 4, 275, $cue['tone']);
                }
            } else {
                foreach ($cue['columns'] as $i => $column) {
                    $accent = $cue['tone'] === 3 && $i % 2 === 0;
                    $speed = $cue['speed'] ?? ($cue['tone'] === 3 ? 190 : 154);
                    $kind = $accent ? 3 : ($cue['tone'] === 3 ? 0 : $cue['tone']);
                    $this->spawn($column * 64, $cue['y'] * 64, 128, $speed, $accent ? 5 : 4, 242, $kind);
                }
            }
        }
    }
}

final class DanmakuDawnFlow {
    public DanmakuDawnSim $sim;
    public int $phaseBreaks = 0;
    private string $stage = 'prelude';
    private int $remaining = 0;
    private array $base;
    private array $dawn;
    private array $profile;

    public function __construct(array $base, string $difficulty) {
        static $dawn;
        $dawn ??= json_decode(file_get_contents(__DIR__ . '/dawn-rules.json'), true, 512, JSON_THROW_ON_ERROR);
        $this->base = $base;
        $this->dawn = $dawn;
        $this->profile = $dawn['profiles'][$difficulty];
        $this->sim = new DanmakuDawnSim($base, $dawn, $this->profile, -1, 0);
    }

    private function openBoss(int $phase): void {
        $old = $this->sim;
        $x = $phase === 0 ? $this->base['boss']['centerX'] * 64 : $old->boss['x'];
        $next = new DanmakuDawnSim($this->base, $this->dawn, $this->profile, $phase, $x);
        foreach ($old->drops as $drop) $old->collect($drop);
        danmaku_copy_arrival($old, $next, 0);
        $next->stats = $old->stats;
        if ($phase > 0) $next->drop($next->boss['x'], $next->boss['y'] + 52 * 64, 2, false);
        $this->sim = $next;
        $this->stage = $phase === 0 ? 'approach' : 'transition';
        $this->remaining = $phase === 0 ? $this->dawn['approach'] : $next->rules['clock']['transitionTicks'];
    }

    public function step(array $input): string {
        if ($this->stage === 'ending') return --$this->remaining === 0 ? 'clear' : 'playing';
        $sim = $this->sim;
        if (in_array($this->stage, ['approach', 'opening', 'transition'], true)) {
            $sim->hold($input);
            if (--$this->remaining === 0) {
                if ($this->stage === 'approach') {
                    $this->stage = 'opening';
                    $this->remaining = $sim->rules['clock']['introTicks'];
                } else {
                    $this->stage = 'active';
                }
            }
            return 'playing';
        }
        $result = $sim->step($input, true);
        if ($result === 'prelude_clear') {
            $this->openBoss(0);
        } elseif ($result === 'phase_clear') {
            $this->phaseBreaks++;
            if ($sim->index < 2) {
                $this->openBoss($sim->index + 1);
            } else {
                $sim->enemies = $sim->shots = [];
                foreach ($sim->drops as $drop) $sim->collect($drop);
                $sim->drops = [];
                $this->stage = 'ending';
                $this->remaining = 110 + 96;
            }
        } elseif ($result === 'dead' || $result === 'timeout') {
            return $result;
        }
        return 'playing';
    }
}
