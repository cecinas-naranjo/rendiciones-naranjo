<?php
/** v463: resumen mensual de la cuadratura de kilos por vendedor. Usa el mismo cálculo diario del Resumen (kilos_de), así coincide con cada ficha. Solo lectura. */
function getKilosMes($token, $mes) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
    if (!preg_match('/^\d{4}-\d{2}$/', (string)$mes)) falla('Elige un mes.');
    $desde = $mes . '-01'; $hasta = date('Y-m-t', strtotime($desde)); if ($hasta > hoy()) $hasta = hoy();
    $vend = []; $dias = 0;
    for ($f = $desde; $f <= $hasta; $f = suma_dias($f, 1)) {
        if (!por_fecha('DESPACHO', $f)) continue;
        try { $r = resumen($f); } catch (Throwable $e) { continue; }
        foreach ($r['porVendedor'] as $t) {
            $k = $t['kilos']; if (!($k['salida'] > 0) && !($k['facturado'] > 0)) continue;
            $u = $t['vendedor'];
            if (!isset($vend[$u])) $vend[$u] = ['usuario' => $u, 'nombre' => $t['nombre'], 'dias' => [], 'productos' => [],
                'salida' => 0, 'retorno' => 0, 'facturado' => 0, 'diferencia' => 0, 'pesos' => 0, 'faltante' => 0, 'sobrante' => 0, 'nDias' => 0, 'nDifDias' => 0, 'diasSinRetorno' => 0];
            $completo = ($t['sinRetorno'] ?? 0) === 0;
            $vend[$u]['dias'][] = ['fecha' => $f, 'salida' => $k['salida'], 'retorno' => $k['retorno'], 'facturado' => $k['facturado'], 'diferencia' => $k['diferencia'],
                'pesos' => $k['diferenciaPesos'], 'completo' => $completo, 'sinRetorno' => $t['sinRetorno'] ?? 0, 'sinPrecio' => $k['sinPrecio'] ?? [],
                'detalle' => array_values(array_map(fn($d) => ['producto' => $d['producto'], 'salida' => round($d['salida'] * 100) / 100, 'retorno' => round($d['retorno'] * 100) / 100,
                    'facturado' => round($d['facturado'] * 100) / 100, 'diferencia' => round($d['diferencia'] * 100) / 100, 'pesos' => $d['monto']], $k['detalle'] ?? []))];
            if (!$completo) { $vend[$u]['diasSinRetorno']++; continue; }            // sin todo el retorno la diferencia no es real: no suma
            $v = &$vend[$u];
            $v['nDias']++; $v['salida'] += $k['salida']; $v['retorno'] += $k['retorno']; $v['facturado'] += $k['facturado']; $v['diferencia'] += $k['diferencia']; $v['pesos'] += $k['diferenciaPesos'];
            if ($k['diferenciaPesos'] > 0) $v['faltante'] += $k['diferenciaPesos']; else $v['sobrante'] += -$k['diferenciaPesos'];
            if (abs($k['diferencia']) > (float)CFGN('TOLERANCIA_KG')) $v['nDifDias']++;
            foreach ($k['detalle'] as $d) {
                $c = $d['codigo']; if (!isset($v['productos'][$c])) $v['productos'][$c] = ['codigo' => $c, 'producto' => $d['producto'], 'salida' => 0, 'retorno' => 0, 'facturado' => 0, 'diferencia' => 0, 'pesos' => 0];
                foreach (['salida', 'retorno', 'facturado', 'diferencia'] as $q) $v['productos'][$c][$q] += $d[$q]; $v['productos'][$c]['pesos'] += $d['monto'];
            }
            unset($v);
        }
    }
    $r2 = fn($n) => round($n * 100) / 100;
    $out = [];
    foreach ($vend as $v) {
        foreach (['salida', 'retorno', 'facturado', 'diferencia'] as $q) $v[$q] = $r2($v[$q]);
        $v['productos'] = array_values(array_map(function ($p) use ($r2) { foreach (['salida', 'retorno', 'facturado', 'diferencia'] as $q) $p[$q] = $r2($p[$q]); return $p; }, $v['productos']));
        usort($v['productos'], fn($a, $b) => abs($b['pesos']) <=> abs($a['pesos']));
        $v['productos'] = array_values(array_filter($v['productos'], fn($p) => abs($p['diferencia']) >= 0.005));
        $out[] = $v;
    }
    usort($out, fn($a, $b) => strcmp($a['nombre'], $b['nombre']));
    return ['mes' => $mes, 'desde' => $desde, 'hasta' => $hasta, 'tolerancia' => (float)CFGN('TOLERANCIA_KG'), 'vendedores' => $out];
}
