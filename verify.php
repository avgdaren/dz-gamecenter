<?php

/**
 * 遊戲中心 gamecenter — 天使幸存者伺服器校驗（第 2 版）
 *
 * 作者：avg达人 / 小双 / 小典（適配 Carinoasd 的 gamecenter）
 *
 * 校驗策略（防繞過多層交叉驗證）：
 *   1. 驗證版本號 (RULE=2)、模式/地圖/角色/星級白名單與基本上下界；
 *   2. 驗證 Park-Miller 種子綁定指紋 (sig)，確保請求來自本次 api.start() 的對局；
 *   3. 驗證武器傷害明細 (weapons)：白名單、必含初始武或其超武、超武數一致、總傷害自洽；
 *   4. 當 victory=1 時，強制校驗 Boss 擊殺證據鏈（理論最大血量、對 Boss 實打傷害 >= 98% 血量、
 *      降臨時間、50% 轉場二階段時間、擊殺時間與軟護甲最低耗時）；
 *   5. 驗證每 30 秒時間軸心跳快照 (timeline) 嚴格單調遞增且區間擊殺速率無異常；
 *   6. 依伺服器公式重算最終分數並回傳 minms 防加速外掛。
 */

if(!defined('IN_DISCUZ')) {
	exit('Access Denied');
}

class gamecenter_verify_angel_survivors {

	const RULE = 2;
	const BOSS_BASE_HP = 45000;

	private static function compute_sig($seed, array $nums) {
		$s = max(1, intval($seed)) % 2147483647;
		foreach($nums as $i => $raw) {
			$v = abs(intval($raw)) % 2147483647;
			$s = ($s + $v + ($i + 1) * 131) % 2147483647;
			if($s <= 0) {
				$s = 1;
			}
			$s = intval(($s * 48271) % 2147483647);
		}
		return $s;
	}

	public static function verify($seed, array $data) {
		$v = isset($data['v']) ? intval($data['v']) : 0;
		if($v !== self::RULE) {
			return array('ok' => 0, 'reason' => '游戏版本已更新，请刷新页面后重新开始');
		}

		$mode = isset($data['mode']) ? strval($data['mode']) : '';
		$validModes = array(
			'standard' => array('dur' => 240, 'mult' => 1.0,  'bossMult' => 1.0),
			'hard'     => array('dur' => 480, 'mult' => 1.45, 'bossMult' => 1.75),
		);
		if(!isset($validModes[$mode])) {
			return array('ok' => 0, 'reason' => '无效的游戏模式');
		}

		$stage = isset($data['stage']) ? strval($data['stage']) : '';
		$validStages = array(
			'cathedral_yard' => array('diff' => 1.0,  'scoreMult' => 1.0),
			'blood_belfry'   => array('diff' => 1.28, 'scoreMult' => 1.15),
		);
		if(!isset($validStages[$stage])) {
			return array('ok' => 0, 'reason' => '无效的战场地图');
		}

		$char = isset($data['char']) ? strval($data['char']) : '';
		$charStartWeapons = array(
			'seraphina' => array('feather_blade', 'seraph_storm'),
			'michael'   => array('thunder_lance', 'divine_judgement'),
			'raphael'   => array('holy_aura', 'eternal_sanctuary'),
			'gabriel'   => array('sacred_cross', 'judgement_boomerang'),
			'lucifer'   => array('abyss_feather', 'morningstar_abyss'),
		);
		if(!isset($charStartWeapons[$char])) {
			return array('ok' => 0, 'reason' => '无效的出战角色');
		}

		$charStar     = isset($data['charStar']) ? intval($data['charStar']) : 0;
		$elapsed      = isset($data['elapsed']) ? intval($data['elapsed']) : -1;
		$kills        = isset($data['kills']) ? intval($data['kills']) : -1;
		$level        = isset($data['level']) ? intval($data['level']) : 0;
		$damage       = isset($data['damage']) ? intval($data['damage']) : -1;
		$evolved      = isset($data['evolved']) ? intval($data['evolved']) : -1;
		$victory      = isset($data['victory']) ? intval($data['victory']) : 0;
		$bossHp       = isset($data['bossHp']) ? intval($data['bossHp']) : 0;
		$bossDmg      = isset($data['bossDmg']) ? intval($data['bossDmg']) : 0;
		$bossSpawnAt  = isset($data['bossSpawnAt']) ? intval($data['bossSpawnAt']) : 0;
		$bossPhase2At = isset($data['bossPhase2At']) ? intval($data['bossPhase2At']) : 0;
		$bossKillAt   = isset($data['bossKillAt']) ? intval($data['bossKillAt']) : 0;
		$sig          = isset($data['sig']) ? intval($data['sig']) : 0;
		$weaponsRaw   = isset($data['weapons']) ? trim(strval($data['weapons'])) : '';
		$timelineRaw  = isset($data['timeline']) ? trim(strval($data['timeline'])) : '';

		if($charStar < 1 || $charStar > 5) {
			return array('ok' => 0, 'reason' => '角色星级数据异常');
		}
		if($elapsed < 5 || $elapsed > 3600) {
			return array('ok' => 0, 'reason' => '对局时长数据异常');
		}
		if($kills < 0 || $kills > 18000) {
			return array('ok' => 0, 'reason' => '击杀数超出合理范围');
		}
		if($level < 1 || $level > 160) {
			return array('ok' => 0, 'reason' => '角色等级数据异常');
		}
		if($damage < 0 || $damage > 200000000) {
			return array('ok' => 0, 'reason' => '总伤害数据异常');
		}
		if($evolved < 0 || $evolved > 6) {
			return array('ok' => 0, 'reason' => '超武数量异常');
		}
		if($victory !== 0 && $victory !== 1) {
			return array('ok' => 0, 'reason' => '通关状态异常');
		}

		// 1. 驗證 Park-Miller 種子綁定指紋
		$expectedSig = self::compute_sig($seed, array(
			$elapsed, $kills, $level, $damage, $evolved, $victory, $bossHp, $bossDmg, $bossKillAt
		));
		if($sig !== $expectedSig) {
			return array('ok' => 0, 'reason' => '对局校验签名无效，请刷新重试');
		}

		// 2. 驗證武器構築與傷害明細自洽
		$allBaseWeapons = array('feather_blade', 'abyss_feather', 'thunder_lance', 'holy_aura', 'star_orbit', 'prayer_orb', 'sacred_cross');
		$allEvoWeapons  = array('seraph_storm', 'morningstar_abyss', 'divine_judgement', 'eternal_sanctuary', 'celestial_orbit', 'astral_barrage', 'judgement_boomerang');
		if($weaponsRaw === '') {
			return array('ok' => 0, 'reason' => '缺少武器构筑数据');
		}
		$wParts = explode(',', $weaponsRaw);
		if(count($wParts) < 1 || count($wParts) > 6) {
			return array('ok' => 0, 'reason' => '武器槽位数量异常');
		}
		$seenWeapons = array();
		$countedEvo = 0;
		$sumWeaponDmg = 0;
		$hasStartWeapon = false;
		foreach($wParts as $wp) {
			$cols = explode(':', $wp);
			if(count($cols) !== 3) {
				return array('ok' => 0, 'reason' => '武器明细格式异常');
			}
			$wid = $cols[0];
			$wlv = intval($cols[1]);
			$wdmg = intval($cols[2]);
			$isBase = in_array($wid, $allBaseWeapons, true);
			$isEvo  = in_array($wid, $allEvoWeapons, true);
			if((!$isBase && !$isEvo) || isset($seenWeapons[$wid])) {
				return array('ok' => 0, 'reason' => '存在非法或重复武器');
			}
			if($wlv < 1 || $wlv > 5 || $wdmg < 0 || $wdmg > $damage + 100) {
				return array('ok' => 0, 'reason' => '武器等级或伤害数据异常');
			}
			$seenWeapons[$wid] = true;
			if($isEvo) {
				$countedEvo++;
			}
			if(in_array($wid, $charStartWeapons[$char], true)) {
				$hasStartWeapon = true;
			}
			$sumWeaponDmg += $wdmg;
		}
		if(!$hasStartWeapon) {
			return array('ok' => 0, 'reason' => '武器构筑与出战角色不匹配');
		}
		if($countedEvo !== $evolved) {
			return array('ok' => 0, 'reason' => '超武数量与武器明细不符');
		}
		// 武器傷害之和不得大於總傷害；若總傷害>0，武器傷害之和應佔合理比例（允許覺醒技貢獻額外傷害）
		if($sumWeaponDmg > intval($damage * 1.05) + 100) {
			return array('ok' => 0, 'reason' => '武器伤害总和与总伤害矛盾');
		}
		if($damage > 5000 && $sumWeaponDmg < intval($damage * 0.45)) {
			return array('ok' => 0, 'reason' => '总伤害来源异常');
		}

		$modeCfg  = $validModes[$mode];
		$stageCfg = $validStages[$stage];

		// 擊殺速率與等級速率上限檢查
		if($kills > intval($elapsed * 16) + 40) {
			return array('ok' => 0, 'reason' => '击杀速率异常，成绩未通过校验');
		}
		if($level > intval($elapsed * 0.45) + 12) {
			return array('ok' => 0, 'reason' => '升级速率异常，成绩未通过校验');
		}
		if($kills > 20 && $damage < $kills * 20) {
			return array('ok' => 0, 'reason' => '击杀与总伤害不匹配');
		}

		// 3. 嚴格校驗 Boss 真實擊殺證據鏈（徹底堵死直接傳 victory=1 繞過）
		if($victory === 1) {
			$powerMult = 1.0 + ($evolved * 0.72) + (($charStar - 1) * 0.12);
			$expectedBossHp = intval(round(self::BOSS_BASE_HP * $stageCfg['diff'] * $modeCfg['bossMult'] * $powerMult));

			if($bossHp < intval($expectedBossHp * 0.95) || $bossHp > intval($expectedBossHp * 1.25)) {
				return array('ok' => 0, 'reason' => 'Boss 血量校验不符，成绩被拒绝');
			}
			if($bossDmg < intval($bossHp * 0.98)) {
				return array('ok' => 0, 'reason' => '未检测到有效击杀 Boss 伤害记录');
			}
			if($damage < $bossDmg) {
				return array('ok' => 0, 'reason' => '总伤害低于 Boss 承伤，数据异常');
			}
			if($bossSpawnAt < $modeCfg['dur'] - 2) {
				return array('ok' => 0, 'reason' => 'Boss 降临时间异常');
			}
			if($bossPhase2At < $bossSpawnAt + 3) {
				return array('ok' => 0, 'reason' => '未检测到 Boss 二阶段转场记录');
			}
			if($bossKillAt < $bossPhase2At + 4 || ($bossKillAt - $bossSpawnAt) < 12) {
				return array('ok' => 0, 'reason' => 'Boss 击杀耗时违背护甲物理下限');
			}
			if($elapsed < $bossKillAt - 1) {
				return array('ok' => 0, 'reason' => '对局总时长与 Boss 击杀时间矛盾');
			}
		}

		// 4. 驗證每 30 秒時間軸快照嚴格單調遞增（防止掛機最後一秒改內存）
		if($timelineRaw === '') {
			return array('ok' => 0, 'reason' => '缺少对局过程快照数据');
		}
		$snaps = explode(',', $timelineRaw);
		$expectedMinSnaps = intval(floor($elapsed / 30)) + 1;
		if(count($snaps) < max(1, $expectedMinSnaps - 1) || count($snaps) > 130) {
			return array('ok' => 0, 'reason' => '对局快照数量与时长不符');
		}
		$prevT = -1;
		$prevK = -1;
		$prevLv = 0;
		$prevD = -1;
		foreach($snaps as $sn) {
			$c = explode(':', $sn);
			if(count($c) !== 4) {
				return array('ok' => 0, 'reason' => '对局快照格式异常');
			}
			$st = intval($c[0]);
			$sk = intval($c[1]);
			$slv = intval($c[2]);
			$sd = intval($c[3]);
			if($st < $prevT || $sk < $prevK || $slv < $prevLv || $sd < $prevD) {
				return array('ok' => 0, 'reason' => '对局快照非单调递增，疑似篡改');
			}
			if($prevT >= 0) {
				$dt = max(1, $st - $prevT);
				if(($sk - $prevK) > ($dt * 24 + 55)) {
					return array('ok' => 0, 'reason' => '单区间击杀增速异常，成绩未通过校验');
				}
			}
			$prevT = $st;
			$prevK = $sk;
			$prevLv = $slv;
			$prevD = $sd;
		}
		if(abs($prevT - $elapsed) > 3 || abs($prevK - $kills) > 20 || abs($prevLv - $level) > 2) {
			return array('ok' => 0, 'reason' => '最终快照与结算数据不一致');
		}

		// 5. 伺服器端確定性計分公式
		$baseScore = ($elapsed * 15) + ($kills * 12) + ($evolved * 800) + ($victory === 1 ? 5000 : 0);
		$finalScore = intval(round($baseScore * $modeCfg['mult'] * $stageCfg['scoreMult']));

		return array(
			'ok'    => 1,
			'score' => $finalScore,
			'minms' => $elapsed * 1000,
		);
	}
}
