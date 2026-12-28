<?php
/** v459: últimos precios facturados por producto (Mi DTE), por categoría. Solo lectura. */
function ultimosPrecios($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
    $desde = suma_dias(hoy(), -400);
    $st = pdo()->prepare("SELECT codigo, fecha, precio, tipo FROM VENTAS_DETALLE WHERE fecha >= ? AND precio > 0 AND (es_guia IS NULL OR es_guia <> 'TRUE') ORDER BY fecha DESC");
    $st->execute([$desde]);
    $por = [];                                   // código → fecha → [precio => veces]
    foreach ($st->fetchAll() as $r) {
        if (stripos((string)$r['tipo'], 'nota de cr') !== false) continue;
        $c = code_key((string)$r['codigo']); if ($c === '' || $c[0] === '?') continue;
        $p = (int)round((float)$r['precio']);
        $por[$c][(string)$r['fecha']][$p] = ($por[$c][(string)$r['fecha']][$p] ?? 0) + 1;
    }
    $moda = function (array $m) { arsort($m); return (int)array_key_first($m); };
    $out = [];
    foreach (leer_productos() as $p) {
        if (strtoupper($p['activo']) === 'FALSE' || !vigente($p)) continue;
        $c = code_key($p['codigo']); $o = ['codigo' => $c, 'categoria' => categoria_de($p), 'producto' => $p['nombre_vis'] !== '' ? $p['nombre_vis'] : nombre_vis($p['nombre']),
            'unidad' => $p['unidad'], 'ultimo' => '', 'fecha' => '', 'minDia' => '', 'maxDia' => '', 'anterior' => '', 'fechaAnterior' => '', 'referencia' => num($p['precio'])];
        if (!empty($por[$c])) {
            $f = array_keys($por[$c]); rsort($f);
            $d = $por[$c][$f[0]]; $o['ultimo'] = $moda($d); $o['fecha'] = $f[0]; $o['minDia'] = min(array_keys($d)); $o['maxDia'] = max(array_keys($d));
            foreach (array_slice($f, 1) as $fd) { $mo = $moda($por[$c][$fd]); if ($mo !== $o['ultimo']) { $o['anterior'] = $mo; $o['fechaAnterior'] = $fd; break; } }
        }
        $out[] = $o;
    }
    usort($out, fn($a, $b) => [$a['categoria'], $a['producto']] <=> [$b['categoria'], $b['producto']]);
    return ['hoy' => hoy(), 'productos' => $out];
}
