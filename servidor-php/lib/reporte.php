<?php
// Reporte de venta mensual («BASE DE INGRESO VENDEDORES»): cifras por día y por línea (T1..Tn, Supermercado, Distribuidor).
// El Excel se arma en el navegador con estos datos. Puerto de infLineas_/infDatos_ de APPS_SCRIPT.js (v241).
function rep_lineas(): array {
    $rutas = [];
    foreach (vendedores() as $u) {
        $ts = array_values(array_filter(array_map(fn($x) => strtoupper(trim($x)), explode(',', (string)$u['terminales'])), fn($x) => preg_match('/^NARANJOT\d+$/', $x)));
        if ($ts) $rutas[] = ['usuario' => $u['usuario'], 'nombre' => trim($u['nombre']), 'ts' => $ts, 'n' => min(array_map(fn($t) => (int)substr($t, 8), $ts))];
    }
    usort($rutas, fn($a, $b) => $a['n'] <=> $b['n']);
    $term = []; $nombres = []; $usr = [];
    foreach ($rutas as $i => $r) { foreach ($r['ts'] as $t) $term[$t] = $i; $nombres[] = ['T' . ($i + 1), $r['nombre']]; $usr[$r['usuario']] = $i; }
    $n = count($rutas); $term['SUPERMERCADO'] = $n; $nombres[] = ['', 'Supermercado']; $term['BODEGA'] = $n + 1; $nombres[] = ['', 'Distribuidor'];
    $usr['SUPERMERCADOS'] = $n;
    return ['term' => $term, 'nombres' => $nombres, 'n' => count($nombres), 'rutas' => $n, 'usr' => $usr];
}
function rep_datos(string $desde, string $hasta, array $L): array {
    $n = $L['n']; $z = fn() => array_fill(0, $n, 0.0);
    $por = []; $nc = ['venta' => $z(), 'kilos' => $z(), 'propios' => $z()];
    $dia = function (string $f) use (&$por, $z, $n) { if (!isset($por[$f])) $por[$f] = ['venta' => $z(), 'kilos' => $z(), 'folF' => $z(), 'folB' => $z(), 'propios' => $z(), 'retorno' => $z(), 'credito' => $z(), 'cobranza' => $z(), 'rutF' => array_fill(0, $n, []), 'rutB' => array_fill(0, $n, []), 'prod' => []]; return $f; };
    $esNC = fn($t) => (bool)preg_match('/cr[eé]dito/iu', (string)$t);
    for ($f = $desde; $f <= $hasta; $f = suma_dias($f, 1)) {
        foreach (por_fecha('DOCUMENTOS', $f) as $d) {
            if (es_guia($d['tipo'])) continue; $i = $L['term'][strtoupper(trim((string)$d['terminal']))] ?? null; if ($i === null) continue;
            $neto = num($d['total']) / 1.19;
            if ($esNC($d['tipo'])) { $nc['venta'][$i] += abs($neto); continue; }
            $dia($f); $rut = rut_norm($d['rut']) ?: ('N' . norm_txt($d['cliente']));
            $por[$f]['venta'][$i] += $neto;
            if (preg_match('/boleta/iu', (string)$d['tipo'])) { $por[$f]['folB'][$i]++; $por[$f]['rutB'][$i][$rut] = 1; }
            elseif (preg_match('/factura/iu', (string)$d['tipo'])) { $por[$f]['folF'][$i]++; $por[$f]['rutF'][$i][$rut] = 1; }
        }
        foreach (por_fecha('VENTAS_DETALLE', $f) as $r) {
            if (es_guia_flag($r['es_guia'])) continue; $i = $L['term'][strtoupper(trim((string)$r['terminal']))] ?? null; if ($i === null) continue;
            $kg = num($r['cantidad']); $neto = num($r['neto']) ?: num($r['total']) / 1.19; $prop = strtoupper((string)$r['categoria']) === 'PROPIOS';
            if ($esNC($r['tipo'])) { $nc['kilos'][$i] += abs($kg); if ($prop) $nc['propios'][$i] += abs($neto); continue; }
            $dia($f); $por[$f]['kilos'][$i] += $kg; if ($prop) $por[$f]['propios'][$i] += $neto;
            $kp = norm_txt($r['producto']); $por[$f]['prod'][$kp] = ($por[$f]['prod'][$kp] ?? 0) + $kg;
        }
        foreach (consultar('DESPACHO', ['fecha' => $f]) as $x) { $i = $L['usr'][$x['vendedor']] ?? null; if ($i === null || strtoupper((string)$x['unidad']) !== 'KG') continue; $r = num($x['retorno']); if ($r) { $dia($f); $por[$f]['retorno'][$i] += $r; } }
        foreach (consultar('PAGOS', ['fecha' => $f]) as $x) { $i = $L['usr'][$x['vendedor']] ?? null; if ($i === null || !in_array($x['forma'], ['CREDITO', 'CHEQUE'], true)) continue; $dia($f); $por[$f]['credito'][$i] += num($x['monto']) / 1.19; }
        foreach (consultar('COBRANZA', ['fecha' => $f]) as $x) { $i = $L['usr'][$x['vendedor']] ?? null; if ($i === null) continue; $dia($f); $por[$f]['cobranza'][$i] += num($x['monto']); }
    }
    // Supermercados y distribuidores: todo lo facturado es crédito (igual que en Saldos)
    foreach ($por as $f => $x) foreach ([$n - 2, $n - 1] as $i) $por[$f]['credito'][$i] = $x['venta'][$i];
    foreach ($por as $f => $x) { $por[$f]['rutF'] = array_map('count', $x['rutF']); $por[$f]['rutB'] = array_map('count', $x['rutB']); }
    $rd = function ($v) use (&$rd) { return is_array($v) ? array_map($rd, $v) : (is_float($v) ? round($v, 2) : $v); };
    return ['por' => $rd($por), 'nc' => $rd($nc)];
}
function reporteVenta($token, $mes = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
    $mes = preg_match('/^\d{4}-\d{2}$/', (string)$mes) ? (string)$mes : substr(hoy(), 0, 7);
    [$A, $M] = array_map('intval', explode('-', $mes)); $ant = $M === 1 ? ($A - 1) . '-12' : $A . '-' . str_pad((string)($M - 1), 2, '0', STR_PAD_LEFT);
    $ult = fn($m) => $m . '-' . date('t', strtotime($m . '-01'));
    $L = rep_lineas(); $D = rep_datos($mes . '-01', $ult($mes), $L); $P = rep_datos($ant . '-01', $ult($ant), $L);
    return ['mes' => $mes, 'ant' => $ant, 'lineas' => $L['nombres'], 'actual' => $D, 'anterior' => $P];
}
