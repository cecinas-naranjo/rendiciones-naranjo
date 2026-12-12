<?php
// Descarga del Excel de una rendición con enlace firmado (válido 24 h). No expone la carpeta de archivos.
mb_internal_encoding('UTF-8');
$rutaConfig = __DIR__ . '/config.php';
if (!file_exists($rutaConfig)) { http_response_code(500); exit('Falta config.php'); }
$CONFIG = require $rutaConfig;
require __DIR__ . '/lib/util.php';
require __DIR__ . '/lib/xlsx.php';
require __DIR__ . '/lib/archivo.php';
$f = (string)($_GET['f'] ?? ''); $t = (string)($_GET['t'] ?? ''); $e = (int)($_GET['e'] ?? 0); $s = (string)($_GET['s'] ?? '');
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $f) || !in_array($t, ['D', 'B'], true) || $e < time() || !hash_equals(firma_archivo($f, $t, $e), $s)) { http_response_code(403); exit('Enlace no válido o vencido. Vuelve a abrirlo desde la app.'); }
$ruta = ruta_rendicion($f, $t === 'B');
if (!is_file($ruta)) { http_response_code(404); exit('El archivo no existe.'); }
header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
header('Content-Disposition: attachment; filename="' . rawurlencode(basename($ruta)) . '"; filename*=UTF-8\'\'' . rawurlencode(basename($ruta)));
header('Content-Length: ' . filesize($ruta)); header('Cache-Control: private, no-store');
readfile($ruta);
