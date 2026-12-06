<?php
// 仅供本地 CLI 自动化校验使用；HTTP 访问直接 404
if(PHP_SAPI !== 'cli') {
	http_response_code(404);
	exit;
}
define('IN_DISCUZ', true);
require_once dirname(__DIR__).'/verify.php';

$raw = stream_get_contents(STDIN);
$req = json_decode($raw, true);
if(!is_array($req) || !isset($req['seed'], $req['data']) || !is_array($req['data'])) {
	echo json_encode(['ok' => 0, 'reason' => 'invalid cli input'], JSON_UNESCAPED_UNICODE);
	exit(1);
}
$res = gamecenter_verify_slide_blocks::verify((int)$req['seed'], $req['data']);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
