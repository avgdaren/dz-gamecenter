<?php
/**
 * 天使幸存者 verify.php 本地自測腳本
 * 驗證：正常對局不誤判 + 各類非法/作弊數據被拒絕
 */
define('IN_DISCUZ', true);
require_once __DIR__ . '/../verify.php';

$cases = array(
	array(
		'name' => '正常标准局通关（04:38, 2673杀, 3超武）',
		'expectOk' => 1,
		'data' => array('v' => 1, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'gabriel', 'elapsed' => 278, 'kills' => 2673, 'level' => 55, 'damage' => 1590000, 'evolved' => 3, 'victory' => 1),
	),
	array(
		'name' => '正常困难局中途失败（05:10, 1800杀, 1超武）',
		'expectOk' => 1,
		'data' => array('v' => 1, 'mode' => 'hard', 'stage' => 'blood_belfry', 'char' => 'lucifer', 'elapsed' => 310, 'kills' => 1800, 'level' => 42, 'damage' => 980000, 'evolved' => 1, 'victory' => 0),
	),
	array(
		'name' => '非法：未满240秒却宣称标准局通关',
		'expectOk' => 0,
		'data' => array('v' => 1, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'seraphina', 'elapsed' => 120, 'kills' => 500, 'level' => 20, 'damage' => 100000, 'evolved' => 1, 'victory' => 1),
	),
	array(
		'name' => '非法：击杀速率作弊（10秒击杀9999）',
		'expectOk' => 0,
		'data' => array('v' => 1, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'seraphina', 'elapsed' => 10, 'kills' => 9999, 'level' => 10, 'damage' => 999999, 'evolved' => 0, 'victory' => 0),
	),
	array(
		'name' => '非法：超武数量越界（7把）',
		'expectOk' => 0,
		'data' => array('v' => 1, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'michael', 'elapsed' => 260, 'kills' => 1000, 'level' => 30, 'damage' => 500000, 'evolved' => 7, 'victory' => 1),
	),
	array(
		'name' => '非法：错误版本号',
		'expectOk' => 0,
		'data' => array('v' => 99, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'michael', 'elapsed' => 260, 'kills' => 1000, 'level' => 30, 'damage' => 500000, 'evolved' => 2, 'victory' => 1),
	),
);

$failed = 0;
foreach($cases as $c) {
	$res = gamecenter_verify_angel_survivors::verify(123456, $c['data']);
	$ok = isset($res['ok']) ? intval($res['ok']) : 0;
	if($ok !== $c['expectOk']) {
		echo "[FAIL] {$c['name']} -> got ok={$ok}, reason=" . (isset($res['reason']) ? $res['reason'] : '') . "\n";
		$failed++;
	} else {
		$extra = $ok ? "score={$res['score']} minms={$res['minms']}" : "reason={$res['reason']}";
		echo "[PASS] {$c['name']} ({$extra})\n";
	}
}

exit($failed > 0 ? 1 : 0);
