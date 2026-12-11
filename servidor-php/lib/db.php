<?php
// Capa de datos: mismas tablas y columnas que las hojas de la planilla (SCHEMA), pero en MySQL.
// Así el código del servidor se porta casi tal cual: leer('PAGOS'), agregar('PAGOS', [...]), actualizar(...), borrar(...).
// Cada fila trae `_row` (= `_id` de la base) para mantener la costumbre del servidor antiguo.

function pdo(): PDO {
    static $p = null;
    if ($p) return $p;
    if (cfg('driver', 'mysql') === 'sqlite') {
        $p = new PDO('sqlite:' . cfg('sqlite_archivo', __DIR__ . '/../prueba.sqlite'));
    } else {
        $dsn = 'mysql:host=' . cfg('db_host', 'localhost') . ';dbname=' . cfg('db_nombre') . ';charset=utf8mb4';
        $p = new PDO($dsn, cfg('db_usuario'), cfg('db_clave'), [PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4, time_zone = '" . date('P') . "'"]);
    }
    $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $p->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    return $p;
}
function es_sqlite(): bool { return cfg('driver', 'mysql') === 'sqlite'; }

function esquema(string $t): array {
    $s = negocio()['SCHEMA'];
    if (!isset($s[$t])) throw new Exception('Tabla desconocida: ' . $t);
    return $s[$t];
}
function es_num(string $col): bool { static $n = null; if ($n === null) $n = array_flip(negocio()['NUM']); return isset($n[$col]); }

/** Convierte una fila de la base al formato de la planilla: texto ('' si vacío) y números como número ('' si vacío). */
function fila_a_obj(string $t, array $r): array {
    $o = ['_row' => (int)$r['_id']];
    foreach (esquema($t) as $c) {
        $v = $r[$c] ?? null;
        if (es_num($c)) $o[$c] = ($v === null || $v === '') ? '' : (float)$v;
        else $o[$c] = $v === null ? '' : (string)$v;
    }
    return $o;
}
function q(string $id): string { return '`' . str_replace('`', '', $id) . '`'; }

/** Todas las filas de una tabla (memoria por petición, se invalida al escribir). */
function leer(string $t): array {
    global $MEMO;
    if (!isset($MEMO[$t])) {
        $MEMO[$t] = [];
        foreach (pdo()->query('SELECT * FROM ' . q($t) . ' ORDER BY _id') as $r) $MEMO[$t][] = fila_a_obj($t, $r);
    }
    return array_map(fn($x) => $x, $MEMO[$t]);
}
/** Filas que cumplen columna = valor (usa la base, con índice). $donde: ['fecha' => '2026-12-11', 'vendedor' => 'JAVIER'] */
function consultar(string $t, array $donde = [], string $orden = '_id'): array {
    $cols = esquema($t); $sql = 'SELECT * FROM ' . q($t); $par = []; $w = [];
    foreach ($donde as $c => $v) { if (!in_array($c, $cols, true) && $c !== '_id') throw new Exception("Columna desconocida $t.$c"); $w[] = q($c) . ' = ?'; $par[] = $v; }
    if ($w) $sql .= ' WHERE ' . implode(' AND ', $w);
    $sql .= ' ORDER BY ' . q($orden);
    $st = pdo()->prepare($sql); $st->execute($par);
    return array_map(fn($r) => fila_a_obj($t, $r), $st->fetchAll());
}
function olvidar(string $t): void { global $MEMO; unset($MEMO[$t]); }

function valor_db(string $c, $v) {
    if ($v === null) return null;
    if (es_num($c)) return $v === '' ? null : num($v);
    if (is_bool($v)) return $v ? 'TRUE' : 'FALSE';
    return (string)$v;
}
/** Agrega filas (arreglos asociativos; las columnas que falten quedan vacías). */
function agregar(string $t, array $filas): void {
    if (!$filas) return;
    $cols = esquema($t);
    $sql = 'INSERT INTO ' . q($t) . ' (' . implode(',', array_map('q', $cols)) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')';
    $db = pdo(); $own = !$db->inTransaction(); if ($own) $db->beginTransaction();
    try {
        $st = $db->prepare($sql);
        foreach ($filas as $f) $st->execute(array_map(fn($c) => valor_db($c, $f[$c] ?? null), $cols));
        if ($own) $db->commit();
    } catch (Throwable $e) { if ($own && $db->inTransaction()) $db->rollBack(); throw $e; }
    olvidar($t);
}
/** Reemplaza todos los datos de una fila (por _row). */
function actualizar(string $t, int $row, array $f): void {
    $cols = esquema($t);
    $st = pdo()->prepare('UPDATE ' . q($t) . ' SET ' . implode(',', array_map(fn($c) => q($c) . ' = ?', $cols)) . ' WHERE _id = ?');
    $st->execute(array_merge(array_map(fn($c) => valor_db($c, $f[$c] ?? null), $cols), [$row]));
    olvidar($t);
}
/** Cambia solo algunas columnas de una fila. */
function cambiar(string $t, int $row, array $cambios): void {
    if (!$cambios) return; $cols = esquema($t);
    foreach ($cambios as $c => $_) if (!in_array($c, $cols, true)) throw new Exception("Columna desconocida $t.$c");
    $st = pdo()->prepare('UPDATE ' . q($t) . ' SET ' . implode(',', array_map(fn($c) => q($c) . ' = ?', array_keys($cambios))) . ' WHERE _id = ?');
    $st->execute(array_merge(array_map(fn($c, $v) => valor_db($c, $v), array_keys($cambios), array_values($cambios)), [$row]));
    olvidar($t);
}
function borrar(string $t, array $rows): void {
    $rows = array_values(array_filter(array_map('intval', $rows)));
    if (!$rows) return;
    foreach (array_chunk($rows, 500) as $ch)
        pdo()->prepare('DELETE FROM ' . q($t) . ' WHERE _id IN (' . implode(',', array_fill(0, count($ch), '?')) . ')')->execute($ch);
    olvidar($t);
}

/** Equivalente a withLock_: una sola escritura crítica a la vez. Nada lento (archivos, Drive) dentro. */
function con_candado(callable $fn) {
    static $nivel = 0;
    if ($nivel > 0) { $nivel++; try { return $fn(); } finally { $nivel--; } }
    $db = pdo(); $mysql = !es_sqlite();
    if ($mysql) { $ok = $db->query("SELECT GET_LOCK('naranjo_rendiciones', 30)")->fetchColumn(); if ((int)$ok !== 1) falla('El servidor está ocupado. Intenta de nuevo en un momento.'); }
    $nivel = 1;
    try { return $fn(); }
    finally { $nivel = 0; if ($mysql) { try { $db->query("SELECT RELEASE_LOCK('naranjo_rendiciones')")->fetchColumn(); } catch (Throwable $e) {} } }
}
