<?php
// Descarga del Excel de una rendición con enlace firmado (válido 24 h). No expone la carpeta de archivos.
mb_internal_encoding('UTF-8');
$rutaConfig = __DIR__ . '/config.php';
if (!file_exists($rutaConfig)) { http_response_code(500); exit('Falta config.php'); }
$CONFIG = require $rutaConfig;
require __DIR__ . '/lib/util.php';
require __DIR__ . '/lib/xlsx.php';
require __DIR__ . '/lib/archivo.php';
require __DIR__ . '/lib/adjuntos.php';
if (isset($_GET['a'])) {   // foto o comprobante de respaldo
    $a = (string)$_GET['a']; $e = (int)($_GET['e'] ?? 0); $s = (string)($_GET['s'] ?? '');
    if ($e < time() || !hash_equals(firma_archivo($a, 'A', $e), $s)) { http_response_code(403); exit('Enlace no válido o vencido. Vuelve a abrirlo desde la app.'); }
    $ruta = ruta_adjunto($a); if (!$ruta || !is_file($ruta)) { http_response_code(404); exit('El archivo no existe.'); }
    $ext = strtolower(pathinfo($ruta, PATHINFO_EXTENSION)); $mime = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'pdf' => 'application/pdf', 'webp' => 'image/webp'][$ext] ?? 'application/octet-stream';
    header('Content-Type: ' . $mime); header('Content-Disposition: inline; filename*=UTF-8\'\'' . rawurlencode(basename($ruta))); header('Content-Length: ' . filesize($ruta)); header('Cache-Control: private, no-store'); readfile($ruta); exit;
}
$f = (string)($_GET['f'] ?? ''); $t = (string)($_GET['t'] ?? ''); $e = (int)($_GET['e'] ?? 0); $s = (string)($_GET['s'] ?? '');
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $f) || !in_array($t, ['D', 'B', 'V'], true) || $e < time() || !hash_equals(firma_archivo($f, $t . ($t === 'V' ? (string)($_GET['v'] ?? '') : ''), $e), $s)) { http_response_code(403); exit('Enlace no válido o vencido. Vuelve a abrirlo desde la app.'); }
$ruta = $t === 'V' ? ruta_vendedor($f, (string)($_GET['v'] ?? '')) : ruta_rendicion($f, $t === 'B');
if (!is_file($ruta)) { http_response_code(404); exit('El archivo no existe.'); }
header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
header('Content-Disposition: attachment; filename="' . rawurlencode(basename($ruta)) . '"; filename*=UTF-8\'\'' . rawurlencode(basename($ruta)));
header('Content-Length: ' . filesize($ruta)); header('Cache-Control: private, no-store');
readfile($ruta);
