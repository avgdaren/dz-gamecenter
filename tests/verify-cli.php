<?php
/**
 * 天使幸存者 verify.php (v2) 本地自測腳本
 * 驗證：正常標準/困難通關與失敗不誤判 + 偽造 Boss 通關/跳階段/武器不符/快照篡改/錯簽名全部被攔截
 */
define('IN_DISCUZ', true);
require_once __DIR__ . '/../verify.php';

function make_sig($seed, $d) {
	$nums = array($d['elapsed'], $d['kills'], $d['level'], $d['damage'], $d['evolved'], $d['victory'], $d['bossHp'], $d['bossDmg'], $d['bossKillAt']);
	$s = max(1, intval($seed)) % 2147483647;
	foreach($nums as $i => $raw) {
		$v = abs(intval($raw)) % 2147483647;
		$s = ($s + $v + ($i + 1) * 131) % 2147483647;
		if($s <= 0) $s = 1;
		$s = intval(($s * 48271) % 2147483647);
	}
	return $s;
}

$seed = 987654;

// 正常標準局通關：加百列 1★，3 超武 -> Boss 理論血量 = 45000 * (1 + 3*0.72) = 142200
$validWin = array(
	'v' => 2, 'mode' => 'standard', 'stage' => 'cathedral_yard', 'char' => 'gabriel', 'charStar' => 1,
	'elapsed' => 278, 'kills' => 2673, 'level' => 55, 'damage' => 1590000, 'evolved' => 3, 'victory' => 1,
	'bossHp' => 142200, 'bossDmg' => 142800, 'bossSpawnAt' => 240, 'bossPhase2At' => 258, 'bossKillAt' => 278,
	'weapons' => 'judgement_boomerang:1:517932,divine_judgement:1:755472,astral_barrage:1:268090,feather_blade:5:34503',
	'timeline' => '30:80:7:12000,60:240:15:48000,90:520:22:130000,120:890:30:290000,150:1350:38:540000,180:1820:45:880000,210:2240:50:1200000,240:2550:53:1430000,270:2660:55:1560000,278:2673:55:1590000',
);
$validWin['sig'] = make_sig($seed, $validWin);

// 正常困難局中途失敗
$validLose = array(
	'v' => 2, 'mode' => 'hard', 'stage' => 'blood_belfry', 'char' => 'lucifer', 'charStar' => 2,
	'elapsed' => 125, 'kills' => 620, 'level' => 22, 'damage' => 210000, 'evolved' => 0, 'victory' => 0,
	'bossHp' => 0, 'bossDmg' => 0, 'bossSpawnAt' => 0, 'bossPhase2At' => 0, 'bossKillAt' => 0,
	'weapons' => 'abyss_feather:5:160000,holy_aura:3:42000',
	'timeline' => '30:70:6:14000,60:210:12:55000,90:410:17:125000,120:590:21:198000,125:620:22:210000',
);
$validLose['sig'] = make_sig($seed, $validLose);

// 繞過測試 1：直接傳 victory=1 但沒打 Boss（bossDmg=0）
$fakeBoss = $validWin;
$fakeBoss['bossDmg'] = 0;
$fakeBoss['sig'] = make_sig($seed, $fakeBoss);

// 繞過測試 2：跳過二階段直接瞬間秒 Boss
$skipPhase2 = $validWin;
$skipPhase2['bossPhase2At'] = 240;
$skipPhase2['bossKillAt'] = 242;
$skipPhase2['sig'] = make_sig($seed, $skipPhase2);

// 繞過測試 3：篡改武器明細（缺初始武）
$badWeapons = $validWin;
$badWeapons['weapons'] = 'divine_judgement:1:755472,astral_barrage:1:750000,seraph_storm:1:50000';
$badWeapons['sig'] = make_sig($seed, $badWeapons);

// 繞過測試 4：掛機 4 分鐘最後 8 秒瞬刷 2600 殺
$afkCheat = $validWin;
$afkCheat['timeline'] = '30:5:2:1000,60:10:3:2000,90:15:4:3000,120:20:5:4000,150:25:6:5000,180:30:7:6000,210:35:8:7000,240:40:9:8000,270:50:10:9000,278:2673:55:1590000';
$afkCheat['sig'] = make_sig($seed, $afkCheat);

// 繞過測試 5：錯誤種子簽名
$badSig = $validWin;
$badSig['sig'] = 12345;

// 繞過測試 6：舊版 v=1 請求
$oldVer = $validWin;
$oldVer['v'] = 1;

$cases = array(
	array('name' => '正常标准局通关（完整Boss证据链+快照）', 'expectOk' => 1, 'data' => $validWin),
	array('name' => '正常困难局中途失败', 'expectOk' => 1, 'data' => $validLose),
	array('name' => '绕过拦截：宣称通关但 bossDmg=0', 'expectOk' => 0, 'data' => $fakeBoss),
	array('name' => '绕过拦截：跳过二阶段瞬秒 Boss', 'expectOk' => 0, 'data' => $skipPhase2),
	array('name' => '绕过拦截：武器明细不含角色初始武', 'expectOk' => 0, 'data' => $badWeapons),
	array('name' => '绕过拦截：挂机4分钟最后瞬刷击杀', 'expectOk' => 0, 'data' => $afkCheat),
	array('name' => '绕过拦截：错误种子签名', 'expectOk' => 0, 'data' => $badSig),
	array('name' => '绕过拦截：旧版 v=1 请求', 'expectOk' => 0, 'data' => $oldVer),
);

$failed = 0;
foreach($cases as $c) {
	$res = gamecenter_verify_angel_survivors::verify($seed, $c['data']);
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
