<?php

/**
 * 遊戲中心 gamecenter — 天使幸存者伺服器校驗
 *
 * 作者：Antigravity / 小典（適配 Carinoasd 的 gamecenter）
 *
 * 校驗策略：
 *   1. 驗證版本號、模式、地圖、角色白名單與參數合理上下界；
 *   2. 攔截加速/超速通關（回傳 minms 交由平台比對真實耗時）與異常擊殺速率；
 *   3. 依固定伺服器公式重算最終分數（不信任前台送來的 score）。
 */

if(!defined('IN_DISCUZ')) {
	exit('Access Denied');
}

class gamecenter_verify_angel_survivors {

	const RULE = 1;

	public static function verify($seed, array $data) {
		$v = isset($data['v']) ? intval($data['v']) : 0;
		if($v !== self::RULE) {
			return array('ok' => 0, 'reason' => '游戏版本已更新，请刷新页面后重新开始');
		}

		$mode = isset($data['mode']) ? strval($data['mode']) : '';
		$validModes = array(
			'standard' => array('dur' => 240, 'mult' => 1.0),
			'hard'     => array('dur' => 480, 'mult' => 1.45),
		);
		if(!isset($validModes[$mode])) {
			return array('ok' => 0, 'reason' => '无效的游戏模式');
		}

		$stage = isset($data['stage']) ? strval($data['stage']) : '';
		if(!in_array($stage, array('cathedral_yard', 'blood_belfry'), true)) {
			return array('ok' => 0, 'reason' => '无效的战场地图');
		}

		$char = isset($data['char']) ? strval($data['char']) : '';
		if(!in_array($char, array('seraphina', 'michael', 'raphael', 'gabriel', 'lucifer'), true)) {
			return array('ok' => 0, 'reason' => '无效的出战角色');
		}

		$elapsed = isset($data['elapsed']) ? intval($data['elapsed']) : -1;
		$kills   = isset($data['kills']) ? intval($data['kills']) : -1;
		$level   = isset($data['level']) ? intval($data['level']) : 0;
		$damage  = isset($data['damage']) ? intval($data['damage']) : -1;
		$evolved = isset($data['evolved']) ? intval($data['evolved']) : -1;
		$victory = isset($data['victory']) ? intval($data['victory']) : 0;

		// 基本範圍校驗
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

		$modeCfg = $validModes[$mode];

		// 通關必須至少存活到 Boss 降臨時間（標準 240s / 困難 480s）+ 最少 12 秒 Boss 戰
		if($victory === 1 && $elapsed < $modeCfg['dur'] + 12) {
			return array('ok' => 0, 'reason' => '通关耗时异常，成绩未通过校验');
		}

		// 擊殺速率物理上限檢查（每秒最多不超過 16 隻魔物 + 基礎緩衝 40）
		$maxReasonableKills = intval($elapsed * 16) + 40;
		if($kills > $maxReasonableKills) {
			return array('ok' => 0, 'reason' => '击杀速率异常，成绩未通过校验');
		}

		// 等級速率上限檢查
		if($level > intval($elapsed * 0.45) + 12) {
			return array('ok' => 0, 'reason' => '升级速率异常，成绩未通过校验');
		}

		// 伺服器端確定性計分公式
		$stageMult = ($stage === 'blood_belfry') ? 1.15 : 1.0;
		$baseScore = ($elapsed * 15) + ($kills * 12) + ($evolved * 800) + ($victory === 1 ? 5000 : 0);
		$finalScore = intval(round($baseScore * $modeCfg['mult'] * $stageMult));

		return array(
			'ok'    => 1,
			'score' => $finalScore,
			'minms' => $elapsed * 1000,
		);
	}
}
