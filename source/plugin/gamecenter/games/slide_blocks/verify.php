<?php

/**
 * slide_blocks — 滑块消除确定性重播校验器。
 * 适配 Discuz! X5 gamecenter（原作者 Carinoasd，(C) 2026）。
 * 纯离散整数重播，与 game.js 逐字段 100% 一致；不读写数据库、不发积分。
 */

if(!defined('IN_DISCUZ')) {
	exit('Access Denied');
}

class gamecenter_verify_slide_blocks {

	const COLS = 9;
	const ROWS = 9;
	const COLOR_COUNT = 6;
	const SKILL_MAX = 2;
	const SKILL_CHARGE_INTERVAL = 10;
	const INITIAL_ROWS = 2;
	const PERFECT_CLEAR_BONUS = 300;
	const MAX_BYTES = 65536;
	const MAX_ACTIONS = 2500;
	const MIN_MS_PER_ACTION = 250;

	private static $SKILL_KEYS = ['single', 'row', 'color', 'swap'];

	private static function normalize_seed($seed) {
		$s = (int)$seed;
		$s = (($s % 2147483646) + 2147483646) % 2147483646;
		return $s + 1;
	}

	private static function next_rng(&$st) {
		$st['rng'] = ($st['rng'] * 48271) % 2147483647;
		return $st['rng'];
	}

	private static function rand_int(&$st, $maxExclusive) {
		if($maxExclusive <= 1) {
			return 0;
		}
		return self::next_rng($st) % $maxExclusive;
	}

	private static function build_grid($blocks) {
		$grid = [];
		for($r = 0; $r < self::ROWS; $r++) {
			$grid[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
		}
		foreach($blocks as $b) {
			for($c = $b['col']; $c < $b['col'] + $b['width']; $c++) {
				$grid[$b['row']][$c] = $b['id'];
			}
		}
		return $grid;
	}

	private static function find_block_index($blocks, $blockId) {
		foreach($blocks as $idx => $b) {
			if($b['id'] === $blockId) {
				return $idx;
			}
		}
		return -1;
	}

	private static function generate_row_blocks(&$st, $row, $isInitial) {
		if($isInitial) {
			$gapCount = 2 + self::rand_int($st, 2);
		} elseif($st['turn'] < 12) {
			$gapCount = 2 + self::rand_int($st, 2);
		} elseif($st['turn'] < 30) {
			$gapCount = 1 + self::rand_int($st, 3);
		} else {
			$gapCount = 1 + self::rand_int($st, 2);
		}

		$isGap = [false, false, false, false, false, false, false, false, false];
		$placedGaps = 0;
		while($placedGaps < $gapCount) {
			$col = self::rand_int($st, self::COLS);
			if(!$isGap[$col]) {
				$isGap[$col] = true;
				$placedGaps++;
			}
		}

		$created = [];
		$col = 0;
		while($col < self::COLS) {
			if($isGap[$col]) {
				$col++;
				continue;
			}
			$segLen = 0;
			while($col + $segLen < self::COLS && !$isGap[$col + $segLen]) {
				$segLen++;
			}

			$offset = 0;
			while($offset < $segLen) {
				$rem = $segLen - $offset;
				if($rem === 1) {
					$w = 1;
				} elseif($rem === 2) {
					$w = self::rand_int($st, 100) < 65 ? 2 : 1;
				} elseif($rem === 3) {
					$r = self::rand_int($st, 100);
					$w = $r < 45 ? 3 : ($r < 80 ? 2 : 1);
				} else {
					$r = self::rand_int($st, 100);
					$w = $r < 18 ? 4 : ($r < 54 ? 3 : ($r < 84 ? 2 : 1));
				}
				$color = self::rand_int($st, self::COLOR_COUNT);
				$created[] = [
					'id' => $st['nextBlockId']++,
					'row' => $row,
					'col' => $col + $offset,
					'width' => $w,
					'color' => $color,
				];
				$offset += $w;
			}
			$col += $segLen;
		}
		return $created;
	}

	private static function settle_gravity(&$st) {
		$movedAny = true;
		while($movedAny) {
			$movedAny = false;
			usort($st['blocks'], function ($a, $b) {
				if($b['row'] !== $a['row']) {
					return $b['row'] - $a['row'];
				}
				return $a['col'] - $b['col'];
			});
			$grid = self::build_grid($st['blocks']);
			$count = count($st['blocks']);
			for($i = 0; $i < $count; $i++) {
				$b = &$st['blocks'][$i];
				$r = $b['row'];
				while($r + 1 < self::ROWS) {
					$free = true;
					for($c = $b['col']; $c < $b['col'] + $b['width']; $c++) {
						if($grid[$r + 1][$c] !== 0) {
							$free = false;
							break;
						}
					}
					if(!$free) {
						break;
					}
					for($c = $b['col']; $c < $b['col'] + $b['width']; $c++) {
						$grid[$r][$c] = 0;
						$grid[$r + 1][$c] = $b['id'];
					}
					$r++;
					$movedAny = true;
				}
				$b['row'] = $r;
			}
			unset($b);
		}
	}

	private static function find_full_rows($blocks) {
		$counts = [0, 0, 0, 0, 0, 0, 0, 0, 0];
		foreach($blocks as $b) {
			$counts[$b['row']] += $b['width'];
		}
		$full = [];
		for($r = 0; $r < self::ROWS; $r++) {
			if($counts[$r] === self::COLS) {
				$full[] = $r;
			}
		}
		return $full;
	}

	private static function resolve_cascade(&$st, $initialCombo = 0) {
		$combo = $initialCombo;
		while(true) {
			self::settle_gravity($st);
			$fullRows = self::find_full_rows($st['blocks']);
			if(empty($fullRows)) {
				break;
			}
			$combo++;
			$fullSet = array_flip($fullRows);
			$kept = [];
			foreach($st['blocks'] as $b) {
				if(!isset($fullSet[$b['row']])) {
					$kept[] = $b;
				}
			}
			$st['blocks'] = $kept;
			$rowCount = count($fullRows);
			$basePts = $rowCount * 100 + ($rowCount - 1) * 50;
			$st['score'] += $basePts * $combo;

			if(empty($st['blocks'])) {
				$st['score'] += self::PERFECT_CLEAR_BONUS;
			}
		}
		return $combo;
	}

	private static function tick_skill_recharge(&$st) {
		$st['skillCountdown']--;
		if($st['skillCountdown'] <= 0) {
			$st['skillCountdown'] = self::SKILL_CHARGE_INTERVAL;
			$avail = [];
			foreach(self::$SKILL_KEYS as $k) {
				if($st['skills'][$k] < self::SKILL_MAX) {
					$avail[] = $k;
				}
			}
			if(!empty($avail)) {
				$picked = $avail[self::rand_int($st, count($avail))];
				$st['skills'][$picked]++;
			}
		}
	}

	private static function rise_and_spawn(&$st, $currentCombo) {
		foreach($st['blocks'] as $b) {
			if($b['row'] === 0) {
				$st['status'] = 'over';
				return;
			}
		}
		foreach($st['blocks'] as &$b) {
			$b['row']--;
		}
		unset($b);

		$newRow = self::generate_row_blocks($st, self::ROWS - 1, false);
		foreach($newRow as $nb) {
			$st['blocks'][] = $nb;
		}
		self::resolve_cascade($st, $currentCombo);
	}

	private static function create_game($seed) {
		$norm = self::normalize_seed($seed);
		$st = [
			'seed' => $norm,
			'rng' => $norm,
			'nextBlockId' => 1,
			'turn' => 0,
			'score' => 0,
			'status' => 'playing',
			'skills' => [
				'single' => 2,
				'row' => 0,
				'color' => 0,
				'swap' => 0,
			],
			'skillCountdown' => self::SKILL_CHARGE_INTERVAL,
			'blocks' => [],
		];

		for($r = self::ROWS - self::INITIAL_ROWS; $r < self::ROWS; $r++) {
			$rowBlocks = self::generate_row_blocks($st, $r, true);
			foreach($rowBlocks as $rb) {
				$st['blocks'][] = $rb;
			}
		}
		self::settle_gravity($st);

		$guard = 0;
		while(!empty(self::find_full_rows($st['blocks'])) && $guard < 10) {
			$guard++;
			$fullSet = array_flip(self::find_full_rows($st['blocks']));
			$kept = [];
			foreach($st['blocks'] as $b) {
				if(!isset($fullSet[$b['row']])) {
					$kept[] = $b;
				}
			}
			$st['blocks'] = $kept;
			self::settle_gravity($st);
		}
		return $st;
	}

	private static function parse_nonneg_int($str) {
		if(!is_string($str) || $str === '' || !ctype_digit($str)) {
			return null;
		}
		if(strlen($str) > 10) {
			return null;
		}
		return (int)$str;
	}

	public static function verify($seed, $data) {
		if(!is_array($data)) {
			return ['ok' => 0, 'reason' => '提交数据格式无效'];
		}
		if(!isset($data['v']) || (string)$data['v'] !== '1') {
			return ['ok' => 0, 'reason' => '不支持的校验协议版本'];
		}
		if(!isset($data['score']) || !is_scalar($data['score']) || !preg_match('/^\d{1,10}$/', (string)$data['score'])) {
			return ['ok' => 0, 'reason' => '提交分数格式非法'];
		}
		if(!isset($data['actions']) || !is_string($data['actions'])) {
			return ['ok' => 0, 'reason' => '缺少操作日志'];
		}
		$rawActions = $data['actions'];
		if(strlen($rawActions) > self::MAX_BYTES) {
			return ['ok' => 0, 'reason' => '操作日志超出大小限制'];
		}
		if($rawActions === '') {
			return ['ok' => 0, 'reason' => '操作日志为空'];
		}

		$claim = (int)$data['score'];
		$parts = explode(',', $rawActions);
		if(count($parts) > self::MAX_ACTIONS) {
			return ['ok' => 0, 'reason' => '操作步数超出上限'];
		}

		$st = self::create_game($seed);
		$actionCount = 0;

		foreach($parts as $stepIdx => $token) {
			if($st['status'] !== 'playing') {
				return ['ok' => 0, 'reason' => '终局后存在多余操作'];
			}
			$seg = explode(':', $token);
			$op = $seg[0];

			if($op === 'm' && count($seg) === 3) {
				$id = self::parse_nonneg_int($seg[1]);
				$col = self::parse_nonneg_int($seg[2]);
				if($id === null || $col === null) {
					return ['ok' => 0, 'reason' => '滑动参数格式非法'];
				}
				$idx = self::find_block_index($st['blocks'], $id);
				if($idx < 0) {
					return ['ok' => 0, 'reason' => '第 '.($stepIdx + 1).' 步找不到目标彩块'];
				}
				$b = $st['blocks'][$idx];
				$grid = self::build_grid($st['blocks']);
				$minCol = $b['col'];
				while($minCol > 0 && $grid[$b['row']][$minCol - 1] === 0) {
					$minCol--;
				}
				$maxCol = $b['col'];
				while($maxCol + $b['width'] < self::COLS && $grid[$b['row']][$maxCol + $b['width']] === 0) {
					$maxCol++;
				}
				if($col < $minCol || $col > $maxCol || $col === $b['col']) {
					return ['ok' => 0, 'reason' => '第 '.($stepIdx + 1).' 步滑动位置非法'];
				}
				$st['blocks'][$idx]['col'] = $col;
				$combo = self::resolve_cascade($st, 0);
				$st['turn']++;
				self::tick_skill_recharge($st);
				self::rise_and_spawn($st, $combo);
				$actionCount++;
			} elseif($op === 's1' && count($seg) === 2) {
				if($st['skills']['single'] <= 0) {
					return ['ok' => 0, 'reason' => '单点消除技能次数不足'];
				}
				$id = self::parse_nonneg_int($seg[1]);
				if($id === null) {
					return ['ok' => 0, 'reason' => '单点消除参数非法'];
				}
				$idx = self::find_block_index($st['blocks'], $id);
				if($idx < 0) {
					return ['ok' => 0, 'reason' => '单点消除找不到目标彩块'];
				}
				$st['skills']['single']--;
				array_splice($st['blocks'], $idx, 1);
				self::resolve_cascade($st, 0);
				$actionCount++;
			} elseif($op === 's2' && count($seg) === 2) {
				if($st['skills']['row'] <= 0) {
					return ['ok' => 0, 'reason' => '消除一行技能次数不足'];
				}
				$row = self::parse_nonneg_int($seg[1]);
				if($row === null || $row >= self::ROWS) {
					return ['ok' => 0, 'reason' => '消除一行行号非法'];
				}
				$removed = 0;
				$kept = [];
				foreach($st['blocks'] as $b) {
					if($b['row'] === $row) {
						$removed++;
					} else {
						$kept[] = $b;
					}
				}
				if($removed === 0) {
					return ['ok' => 0, 'reason' => '消除一行目标为空行'];
				}
				$st['skills']['row']--;
				$st['blocks'] = $kept;
				$st['score'] += 100;
				if(empty($st['blocks'])) {
					$st['score'] += self::PERFECT_CLEAR_BONUS;
				}
				self::resolve_cascade($st, 1);
				$actionCount++;
			} elseif($op === 's3' && count($seg) === 2) {
				if($st['skills']['color'] <= 0) {
					return ['ok' => 0, 'reason' => '清除同色技能次数不足'];
				}
				$id = self::parse_nonneg_int($seg[1]);
				if($id === null) {
					return ['ok' => 0, 'reason' => '清除同色参数非法'];
				}
				$idx = self::find_block_index($st['blocks'], $id);
				if($idx < 0) {
					return ['ok' => 0, 'reason' => '清除同色找不到目标彩块'];
				}
				$targetColor = $st['blocks'][$idx]['color'];
				$cells = 0;
				$kept = [];
				foreach($st['blocks'] as $b) {
					if($b['color'] === $targetColor) {
						$cells += $b['width'];
					} else {
						$kept[] = $b;
					}
				}
				$st['skills']['color']--;
				$st['blocks'] = $kept;
				$st['score'] += $cells * 10;
				if(empty($st['blocks'])) {
					$st['score'] += self::PERFECT_CLEAR_BONUS;
				}
				self::resolve_cascade($st, 0);
				$actionCount++;
			} elseif($op === 's4' && count($seg) === 4) {
				if($st['skills']['swap'] <= 0) {
					return ['ok' => 0, 'reason' => '换位拖动技能次数不足'];
				}
				$id = self::parse_nonneg_int($seg[1]);
				$r = self::parse_nonneg_int($seg[2]);
				$c = self::parse_nonneg_int($seg[3]);
				if($id === null || $r === null || $c === null) {
					return ['ok' => 0, 'reason' => '换位拖动参数非法'];
				}
				$idx = self::find_block_index($st['blocks'], $id);
				if($idx < 0) {
					return ['ok' => 0, 'reason' => '换位拖动找不到目标彩块'];
				}
				$b = $st['blocks'][$idx];
				if($r >= self::ROWS || $c + $b['width'] > self::COLS || ($r === $b['row'] && $c === $b['col'])) {
					return ['ok' => 0, 'reason' => '换位拖动落点越界或未移动'];
				}
				$grid = self::build_grid($st['blocks']);
				for($cc = $c; $cc < $c + $b['width']; $cc++) {
					$occ = $grid[$r][$cc];
					if($occ !== 0 && $occ !== $b['id']) {
						return ['ok' => 0, 'reason' => '换位拖动落点被占用'];
					}
				}
				$st['skills']['swap']--;
				$st['blocks'][$idx]['row'] = $r;
				$st['blocks'][$idx]['col'] = $c;
				self::resolve_cascade($st, 0);
				$actionCount++;
			} else {
				return ['ok' => 0, 'reason' => '未知或格式错误的操作指令'];
			}
		}

		if($st['status'] !== 'over') {
			return ['ok' => 0, 'reason' => '本局尚未结束，不能提交成绩'];
		}
		if($claim !== $st['score']) {
			return ['ok' => 0, 'reason' => '重播分数与提交成绩不符'];
		}

		$minms = $actionCount * self::MIN_MS_PER_ACTION;
		return ['ok' => 1, 'score' => $st['score'], 'minms' => $minms];
	}
}
