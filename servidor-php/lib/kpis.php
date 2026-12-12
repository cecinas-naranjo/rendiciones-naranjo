<?php
// Indicadores de gestión (ADMIN y GERENCIA). Puerto de kpis_ de APPS_SCRIPT.js (v49).
function kp_signo(array $d): float { return preg_match('/cr[eé]dito/iu', (string)$d['tipo']) ? -abs(num($d['total'])) : num($d['total']); }
function kp_top(array $o, string $k, int $n): array { $a = array_values($o); usort($a, fn($x, $y) => $y[$k] <=> $x[$k]); return array_slice($a, 0, $n); }
function getKpis($token, $desde = '', $hasta = '') {
    auth($token, ['ADMIN', 'GERENCIA']);
    $iso = fn($s) => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$s);
    $hasta = $iso($hasta) ? (string)$hasta : hoy(); $desde = $iso($desde) ? (string)$desde : suma_dias($hasta, -29);
    if ($desde > $hasta) [$desde, $hasta] = [$hasta, $desde];
    if (dias_entre($desde, $hasta) > 400 || (strtotime($hasta) - strtotime($desde)) / 86400 > 400) falla('Elige un período de hasta 13 meses.');
    return kpis_calc($desde, $hasta);
}
function kpis_calc(string $desde, string $hasta): array {
    $hoy = hoy(); $en = fn($f) => $f >= $desde && $f <= $hasta; $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'];
    $nm = fn($u) => ($nom[$u] ?? '') ?: ($u ?: 'Sin asignar'); $esNC = fn($d) => (bool)preg_match('/cr[eé]dito/iu', (string)$d['tipo']);
    $nDias = (int)round((strtotime($hasta) - strtotime($desde)) / 86400) + 1; $ant1 = suma_dias($desde, -1); $ant0 = suma_dias($desde, -$nDias);
    $delta = fn($a, $b) => $b ? round(($a - $b) / abs($b) * 1000) / 10 : null;
    $todos = leer('DOCUMENTOS'); $ventaDe = function ($a, $b) use ($todos) { $s = 0; foreach ($todos as $d) if ($d['fecha'] >= $a && $d['fecha'] <= $b) $s += kp_signo($d); return $s; };
    $docs = array_values(array_filter($todos, fn($d) => $en($d['fecha']))); $docsVenta = array_values(array_filter($docs, fn($d) => !$esNC($d)));
    $venta = $ventaDe($desde, $hasta); $ventaAnt = $ventaDe($ant0, $ant1);
    $serieM = []; foreach ($docs as $d) $serieM[$d['fecha']] = ($serieM[$d['fecha']] ?? 0) + kp_signo($d);
    $serie = []; for ($i = 0; $i < $nDias; $i++) { $f = suma_dias($desde, $i); $serie[] = [$f, r0($serieM[$f] ?? 0)]; }
    $pv = []; $V = function ($u) use (&$pv, $nm) { if (!isset($pv[$u])) $pv[$u] = ['usuario' => $u, 'nombre' => $nm($u), 'venta' => 0, 'docs' => 0, 'credito' => 0, 'descuentos' => 0, 'cobranza' => 0, 'kilos' => 0]; return $u; };
    foreach ($docs as $d) { $u = $V($d['vendedor']); $pv[$u]['venta'] += kp_signo($d); if (!$esNC($d)) $pv[$u]['docs']++; }
    $formas = ['EFECTIVO' => 0, 'TRANSFERENCIA' => 0, 'CHEQUE' => 0, 'CREDITO' => 0, 'NOTA_CREDITO' => 0];
    foreach (leer('PAGOS') as $p) { if (!$en($p['fecha'])) continue; $f = $p['forma'] === 'DEP_EFECTIVO' ? 'EFECTIVO' : $p['forma']; if (isset($formas[$f])) $formas[$f] += num($p['monto']); if ($p['forma'] === 'CREDITO') $pv[$V($p['vendedor'])]['credito'] += num($p['monto']); }
    $totPagos = $formas['EFECTIVO'] + $formas['TRANSFERENCIA'] + $formas['CHEQUE'] + $formas['CREDITO'];
    $descuentos = []; foreach (leer('DESCUENTOS') as $x) { if (!$en($x['fecha'])) continue; $e = (string)($x['estado'] ?: 'PENDIENTE'); $descuentos[$e] = $descuentos[$e] ?? ['n' => 0, 'monto' => 0]; $descuentos[$e]['n']++; $descuentos[$e]['monto'] += num($x['monto']); if ($e === 'APROBADO') $pv[$V($x['vendedor'])]['descuentos'] += num($x['monto']); }
    // cobranza
    $cobAll = leer('COBRANZA'); $cobT = 0; $cobAnt = 0; $cobForma = [];
    foreach ($cobAll as $x) { if ($en($x['fecha'])) { $cobT += num($x['monto']); $f = $x['forma'] ?: 'OTRA'; $cobForma[$f] = ($cobForma[$f] ?? 0) + num($x['monto']); $pv[$V($x['vendedor'])]['cobranza'] += num($x['monto']); } if ($x['fecha'] >= $ant0 && $x['fecha'] <= $ant1) $cobAnt += num($x['monto']); }
    // crédito
    $sal = saldos_clientes(); $plazoPol = fn($n) => $n > 300000 ? 28 : ($n > 120000 ? 21 : ($n > 60000 ? 14 : 7));
    $tramos = [['0 a 7 días', 0, 7], ['8 a 14 días', 8, 14], ['15 a 30 días', 15, 30], ['31 a 60 días', 31, 60], ['Más de 60 días', 61, 1e9]];
    $aging = array_map(fn($t) => ['tramo' => $t[0], 'monto' => 0, 'facturas' => 0], $tramos);
    $deuda = 0; $vencida = 0; $sumaDias = 0; $nFact = 0; $dv = []; $topC = [];
    foreach ($sal['clientes'] as $c) {
        $cv = 0; $cd = 0; $atrasoMax = 0;
        foreach ($c['facturas'] as $f) {
            if ($f['saldo'] <= 0) continue;
            $plazo = $c['condicion'] > 0 ? $c['condicion'] : $plazoPol($f['credito'] / 1.19); $atraso = $f['dias'] - $plazo;
            $cd += $f['saldo']; $deuda += $f['saldo']; $sumaDias += $f['saldo'] * $f['dias']; $nFact++;
            $ti = count($tramos) - 1; foreach ($tramos as $k => $t) if ($f['dias'] >= $t[1] && $f['dias'] <= $t[2]) { $ti = $k; break; }
            $aging[$ti]['monto'] += $f['saldo']; $aging[$ti]['facturas']++;
            $vn = $f['vendedorNombre']; $dv[$vn] = $dv[$vn] ?? ['vendedor' => $vn, 'deuda' => 0, 'vencida' => 0]; $dv[$vn]['deuda'] += $f['saldo'];
            if ($atraso > 0) { $cv += $f['saldo']; $vencida += $f['saldo']; $dv[$vn]['vencida'] += $f['saldo']; $atrasoMax = max($atrasoMax, $atraso); }
        }
        if ($cd > 0) $topC[] = ['cliente' => $c['cliente'], 'rut' => $c['rut'], 'deuda' => r0($cd), 'vencida' => r0($cv), 'atraso' => $atrasoMax, 'ultimoPago' => $c['ultimoPago'] ?: ''];
    }
    $sm = 0; $sd = 0;
    foreach ($sal['clientes'] as $c) foreach ($c['facturas'] as $f) foreach ($f['pagos'] ?? [] as $p) { if (!$en((string)$p['fecha'])) continue; $d = (strtotime((string)$p['fecha']) - strtotime((string)$f['fecha'])) / 86400; $sm += $p['monto']; $sd += $p['monto'] * max(0, $d); }
    $ch = array_values(array_filter(cheques_todos(), fn($c) => $c['estado'] === 'CARTERA')); $en7 = suma_dias($hoy, 7); $sumaCh = fn($xs) => r0(array_sum(array_column($xs, 'monto')));
    // kilos y mermas
    $unidad = []; foreach (leer_productos() as $p) $unidad[code_key($p['codigo'])] = $p['unidad'];
    $det = []; $despDia = []; $detDia = []; $desp = [];
    for ($f = $desde; $f <= $hasta; $f = suma_dias($f, 1)) {
        foreach (por_fecha('VENTAS_DETALLE', $f) as $x) if (!es_guia_flag($x['es_guia'])) { $det[] = $x; $detDia[$f][] = $x; }
        foreach (por_fecha('DESPACHO', $f) as $x) $despDia[$f][] = $x;
    }
    $kilosT = 0; $kp = []; $totKg = 0;
    foreach ($det as $x) { if (($unidad[code_key($x['codigo'])] ?? '') === 'UN') continue; $q = num($x['cantidad']); $kilosT += $q; $totKg += num($x['total']); $pv[$V($x['vendedor'])]['kilos'] += $q; $kp[$x['producto']] = $kp[$x['producto']] ?? ['producto' => $x['producto'], 'kilos' => 0, 'monto' => 0]; $kp[$x['producto']]['kilos'] += $q; $kp[$x['producto']]['monto'] += num($x['total']); }
    $falta = 0; $sobra = 0; $diasDif = 0; $kvd = [];
    foreach ($despDia as $f => $dd0) {
        $dd = $detDia[$f] ?? []; if (!$dd) continue; $pr = precios_kg($dd); $vs = array_unique(array_column($dd0, 'vendedor'));
        foreach ($vs as $v) {
            if (destino_desp($v)) continue;
            $falt = false; foreach ($dd0 as $x) if ($x['vendedor'] === $v && $x['salida'] !== '' && $x['retorno'] === '') $falt = true; if ($falt) continue;
            $k = kilos_de($v, $dd0, $dd, $unidad, $pr, anul_kg($f)); if (!($k['salida'] > 0)) continue;
            if ($k['diferenciaPesos'] > 0) $falta += $k['diferenciaPesos']; else $sobra += -$k['diferenciaPesos'];
            if (abs($k['diferencia']) > CFGN('TOLERANCIA_KG')) $diasDif++;
            $kvd[$v] = $kvd[$v] ?? ['vendedor' => $nm($v), 'kilos' => 0, 'pesos' => 0]; $kvd[$v]['kilos'] += $k['diferencia']; $kvd[$v]['pesos'] += $k['diferenciaPesos'];
        }
    }
    $mer = ['MERMA' => ['n' => 0, 'monto' => 0], 'REPROCESO' => ['n' => 0, 'monto' => 0]]; $mp = [];
    foreach (leer('DEVOLUCIONES') as $x) { if (!$en($x['fecha'])) continue; $t = strtoupper((string)$x['tipo']); $mer[$t] = $mer[$t] ?? ['n' => 0, 'monto' => 0]; $mer[$t]['n']++; $mer[$t]['monto'] += num($x['monto']);
        $mp[$x['producto']] = $mp[$x['producto']] ?? ['producto' => $x['producto'], 'cantidad' => 0, 'n' => 0, 'tipo' => $t]; $mp[$x['producto']]['cantidad'] += num($x['cantidad']); $mp[$x['producto']]['n']++; }
    $merMonto = array_sum(array_column($mer, 'monto'));
    // control
    $sinDet = array_values(array_filter($docsVenta, fn($d) => $d['fecha'] < $hoy && $d['estado'] !== 'DETALLADO')); $sdv = [];
    foreach ($sinDet as $d) { $n = $nm($d['vendedor']); $sdv[$n] = $sdv[$n] ?? ['vendedor' => $n, 'n' => 0, 'monto' => 0]; $sdv[$n]['n']++; $sdv[$n]['monto'] += num($d['total']); }
    $cerradas = []; foreach (leer('RENDICIONES') as $r) if ($r['estado'] === 'CERRADA') $cerradas[$r['fecha']] = 1;
    $abiertos = []; foreach ($docsVenta as $d) if ($d['fecha'] < $hoy && empty($cerradas[$d['fecha']])) $abiertos[$d['fecha']] = 1;
    $cont = array_values(array_filter(leer('CONTEO_EFECTIVO'), fn($x) => $en($x['fecha']) && $x['vendedor'] !== 'GENERAL'));
    $fechasC = array_values(array_unique(array_column($cont, 'fecha'))); rsort($fechasC); $fechasC = array_slice($fechasC, 0, 31);
    $cN = 0; $cOk = 0; $cFalta = 0; $cSobra = 0; $cv = []; $cMalos = [];
    foreach ($fechasC as $f) {
        try { $r = resumen($f); } catch (Throwable $e) { continue; }
        foreach ($r['porVendedor'] as $t) { if ($t['efectivoContado'] === null) continue; $u = $t['usuario'] ?? $t['vendedor']; $dif = r0($t['efectivoDif']); $n = $nm($u); $cN++;
            if ($dif === 0) $cOk++; else { if ($dif < 0) $cFalta += -$dif; else $cSobra += $dif; $cv[$n] = $cv[$n] ?? ['vendedor' => $n, 'falta' => 0, 'sobra' => 0, 'dias' => 0]; $cv[$n]['dias']++; if ($dif < 0) $cv[$n]['falta'] += -$dif; else $cv[$n]['sobra'] += $dif; $cMalos[] = ['fecha' => $f, 'vendedor' => $n, 'dif' => $dif]; } }
    }
    $gas = array_values(array_filter(leer('GASTOS'), fn($x) => $en($x['fecha']))); $gc = [];
    foreach ($gas as $x) { $c = $x['concepto'] ?: 'Sin concepto'; $gc[$c] = ($gc[$c] ?? 0) + num($x['monto']); }
    $gcArr = []; foreach ($gc as $k => $v) $gcArr[$k] = ['concepto' => $k, 'monto' => $v];
    $r1 = fn($n) => round($n * 10) / 10; $r2 = fn($n) => round($n * 100) / 100;
    $pvA = array_values(array_filter($pv, fn($o) => $o['venta'] || $o['docs'])); usort($pvA, fn($a, $b) => $b['venta'] <=> $a['venta']);
    $kg = array_filter(array_values($det), fn($x) => ($unidad[code_key($x['codigo'])] ?? '') !== 'UN');
    $desc = $descuentos['APROBADO']['monto'] ?? 0;
    usort($topC, fn($a, $b) => $b['deuda'] <=> $a['deuda']); $atr = array_values(array_filter($topC, fn($c) => $c['vencida'] > 0)); usort($atr, fn($a, $b) => [$b['atraso'], $b['vencida']] <=> [$a['atraso'], $a['vencida']]);
    return [
        'desde' => $desde, 'hasta' => $hasta, 'hoy' => $hoy, 'dias' => $nDias, 'generado' => ahora(),
        'ventas' => ['total' => r0($venta), 'anterior' => r0($ventaAnt), 'delta' => $delta($venta, $ventaAnt), 'docs' => count($docsVenta), 'ticket' => $docsVenta ? r0($venta / count($docsVenta)) : 0, 'promedioDia' => r0($venta / $nDias), 'serie' => $serie,
            'porVendedor' => array_map(fn($o) => ['nombre' => $o['nombre'], 'venta' => r0($o['venta']), 'docs' => $o['docs'], 'ticket' => $o['docs'] ? r0($o['venta'] / $o['docs']) : 0, 'credito' => r0($o['credito']), 'creditoPct' => $o['venta'] > 0 ? round($o['credito'] / $o['venta'] * 1000) / 10 : 0, 'descuentos' => r0($o['descuentos']), 'cobranza' => r0($o['cobranza']), 'kilos' => $r1($o['kilos'])], $pvA),
            'formas' => array_map(fn($k) => ['forma' => $k, 'monto' => r0($formas[$k])], array_keys($formas)), 'contadoPct' => $totPagos > 0 ? round(($totPagos - $formas['CREDITO']) / $totPagos * 1000) / 10 : 0],
        'credito' => ['deuda' => r0($deuda), 'vencida' => r0($vencida), 'vencidaPct' => $deuda > 0 ? round($vencida / $deuda * 1000) / 10 : 0, 'facturas' => $nFact, 'clientes' => count($topC), 'clientesVencidos' => count($atr),
            'diasPromedioDeuda' => $deuda > 0 ? (int)round($sumaDias / $deuda) : 0, 'diasCobro' => $sm > 0 ? (int)round($sd / $sm) : null,
            'aging' => array_map(fn($a) => ['tramo' => $a['tramo'], 'monto' => r0($a['monto']), 'facturas' => $a['facturas']], $aging),
            'topDeudores' => array_slice($topC, 0, 10), 'topAtrasados' => array_slice($atr, 0, 10),
            'porVendedor' => array_map(fn($o) => ['vendedor' => $o['vendedor'], 'deuda' => r0($o['deuda']), 'vencida' => r0($o['vencida'])], kp_top($dv, 'deuda', 20)),
            'cheques' => ['cartera' => $sumaCh($ch), 'n' => count($ch), 'alDia' => $sumaCh(array_filter($ch, fn($c) => !$c['aFecha'])), 'aFecha' => $sumaCh(array_filter($ch, fn($c) => $c['aFecha'])), 'proximos7' => $sumaCh(array_filter($ch, fn($c) => $c['aFecha'] && $c['fechaCheque'] <= $en7))]],
        'cobranza' => ['total' => r0($cobT), 'anterior' => r0($cobAnt), 'delta' => $delta($cobT, $cobAnt), 'creditoOtorgado' => r0($formas['CREDITO']), 'porForma' => array_map(fn($k) => ['forma' => $k, 'monto' => r0($cobForma[$k])], array_keys($cobForma))],
        'kilos' => ['total' => $r1($kilosT), 'precioPromedio' => $kilosT > 0 ? r0($totKg / $kilosT) : 0, 'productos' => array_map(fn($o) => ['producto' => $o['producto'], 'kilos' => $r1($o['kilos']), 'monto' => r0($o['monto'])], kp_top($kp, 'kilos', 8)),
            'faltante' => r0($falta), 'sobrante' => r0($sobra), 'diasConDiferencia' => $diasDif, 'porVendedor' => array_map(fn($o) => ['vendedor' => $o['vendedor'], 'kilos' => $r2($o['kilos']), 'pesos' => r0($o['pesos'])], kp_top($kvd, 'pesos', 12))],
        'mermas' => ['monto' => r0($merMonto), 'pctVenta' => $venta > 0 ? round($merMonto / $venta * 1000) / 10 : 0, 'porTipo' => array_map(fn($k) => ['tipo' => $k, 'n' => $mer[$k]['n'], 'monto' => r0($mer[$k]['monto'])], array_keys($mer)),
            'productos' => array_map(fn($o) => ['producto' => $o['producto'], 'cantidad' => $r2($o['cantidad']), 'n' => $o['n'], 'tipo' => $o['tipo']], kp_top($mp, 'cantidad', 6))],
        'control' => ['descuentos' => array_map(fn($k) => ['estado' => $k, 'n' => $descuentos[$k]['n'], 'monto' => r0($descuentos[$k]['monto'])], array_keys($descuentos)), 'descuentoPct' => $venta > 0 ? round($desc / $venta * 1000) / 10 : 0,
            'sinDetallar' => ['n' => count($sinDet), 'monto' => r0(array_sum(array_map(fn($d) => num($d['total']), $sinDet))), 'porVendedor' => array_map(fn($o) => ['vendedor' => $o['vendedor'], 'n' => $o['n'], 'monto' => r0($o['monto'])], kp_top($sdv, 'n', 8))],
            'diasSinCerrar' => array_slice(array_reverse(array_keys($abiertos) ? (function ($a) { sort($a); return $a; })(array_keys($abiertos)) : []), 0, 15), 'nDiasSinCerrar' => count($abiertos),
            'efectivo' => ['contados' => $cN, 'cuadran' => $cOk, 'falta' => r0($cFalta), 'sobra' => r0($cSobra), 'porVendedor' => array_map(fn($o) => ['vendedor' => $o['vendedor'], 'dias' => $o['dias'], 'falta' => r0($o['falta']), 'sobra' => r0($o['sobra'])], kp_top($cv, 'falta', 8)), 'recientes' => array_slice($cMalos, 0, 6)],
            'gastos' => ['total' => r0(array_sum(array_map(fn($x) => num($x['monto']), $gas))), 'porConcepto' => array_map(fn($o) => ['concepto' => $o['concepto'], 'monto' => r0($o['monto'])], kp_top($gcArr, 'monto', 6))]]];
}
