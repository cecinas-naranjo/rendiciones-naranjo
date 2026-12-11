<?php
// Carga de datos desde la planilla (migración). Solo funciona si config.php tiene 'migracion_activa' => true.
// La envía la función exportarAMySQL() del Apps Script (EXPORTAR.js). Al terminar la migración: poner 'migracion_activa' => false o borrar este archivo.
$CONFIG = require __DIR__ . '/config.php';
date_default_timezone_set($CONFIG['zona_horaria'] ?? 'America/Santiago');
$MEMO = [];
require __DIR__ . '/lib/util.php';
require __DIR__ . '/lib/db.php';
header('Content-Type: application/json; charset=utf-8');
try {
    if (!cfg('migracion_activa')) falla('La migración está desactivada.');
    $req = json_decode(file_get_contents('php://input'), true);
    if (!is_array($req) || !hash_equals((string)cfg('migracion_clave', ''), (string)($req['clave'] ?? ''))) { usleep(500000); falla('Clave de migración incorrecta.'); }
    $t = (string)($req['tabla'] ?? ''); $cols = esquema($t); $dado = (array)($req['cols'] ?? []);
    foreach ($dado as $c) if (!in_array($c, $cols, true)) falla("Columna desconocida $t.$c");
    $db = pdo();
    if (!empty($req['reemplazar'])) { if (es_sqlite()) { $db->exec('DELETE FROM ' . q($t)); } else { $db->exec('TRUNCATE TABLE ' . q($t)); } }
    $filas = [];
    foreach ((array)($req['filas'] ?? []) as $f) { $x = []; foreach ($dado as $i => $c) $x[$c] = $f[$i] ?? null; $filas[] = $x; }
    agregar($t, $filas);
    $total = (int)$db->query('SELECT COUNT(*) FROM ' . q($t))->fetchColumn();
    echo json_encode(['ok' => true, 'insertadas' => count($filas), 'total_en_tabla' => $total]);
} catch (Falla $e) { echo json_encode(['ok' => false, 'error' => $e->getMessage()]); }
catch (Throwable $e) { error_log('[importar] ' . $e); echo json_encode(['ok' => false, 'error' => 'Error: ' . (cfg('depurar') ? $e->getMessage() : 'revisa el registro de errores del servidor')]); }
