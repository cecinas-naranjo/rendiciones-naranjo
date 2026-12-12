<?php
// TEMPORAL (v372): deja la base vacía para empezar a usar la app con datos reales. Se quita del código apenas se usa.
// Conserva usuarios, productos, clientes, sesiones, el stock de helados y la configuración.
function limpiarParaEmpezar($token, $confirmo = '') {
    auth($token, ['ADMIN']);
    if ($confirmo !== 'EMPEZAR DE CERO') falla('Falta la confirmación.');
    $conservar = ['USUARIOS', 'PRODUCTOS', 'CLIENTES', 'SESIONES', 'HELADOS_MOV', '_config', '_intentos', '_candados'];
    $out = [];
    $pdo = pdo(); $drv = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    $tablas = $drv === 'sqlite' ? $pdo->query("SELECT name FROM sqlite_master WHERE type='table'")->fetchAll(PDO::FETCH_COLUMN) : $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($tablas as $t) {
        if (in_array($t, $conservar, true) || strpos($t, 'sqlite_') === 0) continue;
        $n = (int)$pdo->query('SELECT COUNT(*) FROM `' . $t . '`')->fetchColumn(); $pdo->exec('DELETE FROM `' . $t . '`'); olvidar($t); $out[$t] = $n;
    }
    return ['borradas' => $out];
}
