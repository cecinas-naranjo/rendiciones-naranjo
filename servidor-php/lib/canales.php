<?php
// Bloque 9b: historial de rendiciones, Supermercados y Distribuidores (getCanal) y planilla de cobranza de supermercados.
// Port de historial, getCanal (canal_), cargarSuperCreditos y getSuperCreditos.

function historial($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
    $o = [];
    foreach (leer('RENDICIONES') as $x) {
        $url = ($x['estado'] === 'CERRADA' && is_file(ruta_rendicion($x['fecha'], false))) ? url_archivo($x['fecha'], 'D') : '';
        $o[] = ['fecha' => $x['fecha'], 'estado' => $x['estado'], 'cerrado_por' => $x['cerrado_por'], 'url' => $url];
    }
    usort($o, fn($a, $b) => strcmp((string)$b['fecha'], (string)$a['fecha'])); return array_slice($o, 0, 60);
}
function getCanal($token, $canal = '', $desde = '', $hasta = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA', 'ADMIN']);
    $canal = $canal === 'DISTRIBUIDORES' ? 'DISTRIBUIDORES' : 'SUPERMERCADOS';
    $iso = fn($s) => (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$s);
    $hasta = $iso($hasta) ? (string)$hasta : hoy(); $desde = $iso($desde) ? (string)$desde : suma_dias($hasta, -29);
    if ($desde > $hasta) { $t = $desde; $desde = $hasta; $hasta = $t; }
    if (dias_entre($hasta, $desde) > 400) falla('Elige un período de hasta 13 meses.');
    return canal_datos($canal, $desde, $hasta);
}
function canal_datos(string $canal, string $desde, string $hasta): array {
    $en = fn($f) => $f >= $desde && $f <= $hasta; $esNC = fn($d) => (bool)preg_match('/cr[eé]dito/iu', (string)$d['tipo']);
    $signo = fn($d) => $esNC($d) ? -abs(num($d['total'])) : num($d['total']);
    $docs = []; foreach (leer('DOCUMENTOS') as $d) if ($en($d['fecha']) && !es_guia($d['tipo']) && canal_de_doc($d) === $canal) $docs[] = $d;
    $keys = []; foreach ($docs as $d) $keys[$d['folio_key']] = $d;
    $kc = fn($d) => rut_norm($d['rut']) ?: ('N' . norm_txt($d['cliente']));
    $cli = []; $serieM = [];
    foreach ($docs as $d) {
        $k = $kc($d); if (!isset($cli[$k])) $cli[$k] = ['cliente' => $d['cliente'], 'rut' => $d['rut'] ?: '', 'docs' => 0, 'venta' => 0, 'nc' => 0, 'credito' => 0, 'deuda' => 0, 'vencida' => 0, 'ultima' => '', 'documentos' => []];
        $c = &$cli[$k]; if ($esNC($d)) $c['nc'] += abs(num($d['total'])); else $c['docs']++;
        $c['venta'] += $signo($d); if ($d['fecha'] > $c['ultima']) $c['ultima'] = $d['fecha'];
        $c['documentos'][] = ['fecha' => $d['fecha'], 'tipo' => str_replace(' Electrónica', '', (string)$d['tipo']), 'folio' => $d['folio'], 'total' => r0($signo($d)), 'estado' => $d['estado'], 'condicion' => $d['condicion_dte'] ?? ''];
        $serieM[$d['fecha']] = ($serieM[$d['fecha']] ?? 0) + $signo($d); unset($c);
    }
    $formas = ['EFECTIVO' => 0, 'TRANSFERENCIA' => 0, 'CHEQUE' => 0, 'CREDITO' => 0, 'NOTA_CREDITO' => 0];
    foreach (leer('PAGOS') as $p) { $d = $keys[$p['folio_key']] ?? null; if (!$d) continue; $f = $p['forma'] === 'DEP_EFECTIVO' ? 'EFECTIVO' : $p['forma'];
        if (isset($formas[$f])) $formas[$f] += num($p['monto']); if ($p['forma'] === 'CREDITO' || $p['forma'] === 'CHEQUE') $cli[$kc($d)]['credito'] += num($p['monto']); }
    $sinDetallar = count(array_filter($docs, fn($d) => !$esNC($d) && $d['estado'] !== 'DETALLADO'));
    $sal = saldos_clientes(); $plazoPol = fn($n) => $n > 300000 ? 28 : ($n > 120000 ? 21 : ($n > 60000 ? 14 : 7));
    $deuda = 0; $vencida = 0;
    foreach (array_merge($sal['clientes'], $sal['supermercados'] ?? []) as $sc) {
        $k = rut_norm($sc['rut']); if ($k === '' || !isset($cli[$k]) ) continue;
        foreach ($sc['facturas'] as $f) { $f = (array)$f; if ($f['saldo'] <= 0) continue;
            $plazo = $sc['condicion'] > 0 ? $sc['condicion'] : $plazoPol($f['credito'] / 1.19); $cli[$k]['deuda'] += $f['saldo']; $deuda += $f['saldo'];
            if ($f['dias'] - $plazo > 0) { $cli[$k]['vencida'] += $f['saldo']; $vencida += $f['saldo']; } }
    }
    $unidad = []; $nombreP = []; foreach (leer_productos() as $p) { $unidad[code_key($p['codigo'])] = $p['unidad']; $nombreP[code_key($p['codigo'])] = $p['nombre']; }
    $pr = []; $kilosFact = 0;
    foreach (leer('VENTAS_DETALLE') as $l) { if (es_guia_flag($l['es_guia'])) continue; $d = $keys[$l['folio_key']] ?? null; if (!$d) continue;
        $k = code_key($l['codigo']); $sg = $esNC($d) ? -1 : 1;
        if (!isset($pr[$k])) $pr[$k] = ['producto' => $nombreP[$k] ?? $l['producto'], 'unidad' => $unidad[$k] ?? '', 'cantidad' => 0, 'total' => 0];
        $pr[$k]['cantidad'] += $sg * num($l['cantidad']); $pr[$k]['total'] += $sg * num($l['total']); if ($pr[$k]['unidad'] === 'KG') $kilosFact += $sg * num($l['cantidad']); }
    $esDesp = fn($v) => $canal === 'SUPERMERCADOS' ? ($v === 'SUPERMERCADOS' || $v === 'DISTRIBUIDOR') : (bool)preg_match('/^DIST:/', (string)$v);
    $dp = []; $kp = []; $kSal = 0; $kRet = 0;
    foreach ($pr as $k => $o) if ($o['unidad'] === 'KG') $kp[$k] = ['producto' => $o['producto'], 'facturado' => $o['cantidad'], 'salida' => 0, 'retorno' => 0];
    foreach (leer('DESPACHO') as $x) { if (!$en($x['fecha']) || !$esDesp($x['vendedor'])) continue;
        $k = code_key($x['codigo']); if (($unidad[$k] ?? $x['unidad']) !== 'KG') continue;
        if (!isset($kp[$k])) $kp[$k] = ['producto' => $nombreP[$k] ?? ($x['producto'] ?: $x['codigo']), 'facturado' => 0, 'salida' => 0, 'retorno' => 0];
        $kp[$k]['salida'] += num($x['salida']); $kp[$k]['retorno'] += num($x['retorno']);
        $quien = $canal === 'DISTRIBUIDORES' ? preg_replace('/^DIST:/', '', (string)$x['vendedor']) : 'Supermercados';
        if (!isset($dp[$quien])) $dp[$quien] = ['nombre' => $quien, 'salida' => 0, 'retorno' => 0];
        $dp[$quien]['salida'] += num($x['salida']); $dp[$quien]['retorno'] += num($x['retorno']); $kSal += num($x['salida']); $kRet += num($x['retorno']); }
    $nDias = dias_entre($hasta, $desde) + 1; $serie = []; for ($i = 0; $i < $nDias; $i++) { $f = suma_dias($desde, $i); $serie[] = [$f, r0($serieM[$f] ?? 0)]; }
    $venta = 0; foreach ($docs as $d) $venta += $signo($d); $nDocs = count(array_filter($docs, fn($d) => !$esNC($d)));
    $clientes = [];
    foreach ($cli as $c) { usort($c['documentos'], fn($a, $b) => strcmp((string)$b['fecha'], (string)$a['fecha']));
        $c['venta'] = r0($c['venta']); $c['nc'] = r0($c['nc']); $c['credito'] = r0($c['credito']); $c['deuda'] = r0($c['deuda']); $c['vencida'] = r0($c['vencida']); $clientes[] = $c; }
    usort($clientes, fn($a, $b) => $b['venta'] <=> $a['venta']);
    $r2 = fn($x) => round($x * 100) / 100;
    $prods = array_map(fn($o) => ['producto' => $o['producto'], 'unidad' => $o['unidad'], 'cantidad' => $r2($o['cantidad']), 'total' => r0($o['total'])], array_values($pr)); usort($prods, fn($a, $b) => $b['total'] <=> $a['total']);
    $kprod = array_values(array_filter(array_map(fn($o) => ['producto' => nombre_vis((string)$o['producto']), 'facturado' => $r2($o['facturado']), 'salida' => $r2($o['salida']), 'retorno' => $r2($o['retorno'])], array_values($kp)), fn($o) => $o['facturado'] || $o['salida'] || $o['retorno']));
    usort($kprod, fn($a, $b) => max($b['salida'], $b['facturado']) <=> max($a['salida'], $a['facturado']));
    $pd = array_map(fn($o) => ['nombre' => $o['nombre'], 'salida' => $r2($o['salida']), 'retorno' => $r2($o['retorno'])], array_values($dp)); usort($pd, fn($a, $b) => $b['salida'] <=> $a['salida']);
    return ['canal' => $canal, 'desde' => $desde, 'hasta' => $hasta, 'venta' => r0($venta), 'docs' => $nDocs, 'nClientes' => count($clientes), 'ticket' => $nDocs ? r0($venta / $nDocs) : 0, 'sinDetallar' => $sinDetallar,
        'formas' => ['efectivo' => r0($formas['EFECTIVO']), 'transferencia' => r0($formas['TRANSFERENCIA']), 'cheque' => r0($formas['CHEQUE']), 'credito' => r0($formas['CREDITO'])],
        'deuda' => r0($deuda), 'vencida' => r0($vencida), 'serie' => $serie, 'clientes' => $clientes, 'productos' => array_slice($prods, 0, 25), 'kilosProd' => $kprod,
        'kilos' => ['facturados' => $r2($kilosFact), 'salida' => $r2($kSal), 'retorno' => $r2($kRet), 'despachados' => $r2($kSal - $kRet), 'porDestino' => $pd]];
}

/* ---------- planilla de cobranza de supermercados (v259) ---------- */
function cargarSuperCreditos($token, $datos = []) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $datos = (array)$datos; $fac = (array)($datos['facturas'] ?? []); $cli = (array)($datos['clientes'] ?? []);
    if (!$cli) falla('El archivo no trae clientes. Revisa que sea la planilla de cobranza de supermercados.');
    if (count($fac) > 3000 || count($cli) > 200) falla('El archivo trae demasiados datos.');
    return con_candado(function () use ($u, $datos, $fac, $cli) {
        $viejas = array_column(leer('SUPER_CREDITOS'), '_row'); $ahora = ahora(); $hasta = substr((string)($datos['hasta'] ?? ''), 0, 10); $por = $u['nombre'] ?: $u['usuario']; $filas = [];
        foreach ($cli as $c) { $c = (array)$c; $filas[] = ['tipo' => 'CLIENTE', 'cliente' => trim((string)($c['cliente'] ?? '')), 'rut' => (string)($c['rut'] ?? ''), 'folio' => '', 'fecha' => '', 'total' => '', 'nota' => '',
            'pagadas_n' => r0(num($c['pagadas_n'] ?? 0)), 'pagadas_monto' => r0(num($c['pagadas_monto'] ?? 0)), 'dias_prom' => round(num($c['dias_prom'] ?? 0) * 10) / 10, 'cargado' => $ahora, 'cargado_por' => $por, 'hasta' => $hasta]; }
        foreach ($fac as $f) { $f = (array)$f; $filas[] = ['tipo' => 'FACTURA', 'cliente' => trim((string)($f['cliente'] ?? '')), 'rut' => (string)($f['rut'] ?? ''), 'folio' => (string)($f['folio'] ?? ''), 'fecha' => substr((string)($f['fecha'] ?? ''), 0, 10),
            'total' => r0(num($f['total'] ?? 0)), 'nota' => mb_substr((string)($f['nota'] ?? ''), 0, 60), 'pagadas_n' => '', 'pagadas_monto' => '', 'dias_prom' => '', 'cargado' => $ahora, 'cargado_por' => $por, 'hasta' => $hasta]; }
        if ($viejas) borrar('SUPER_CREDITOS', $viejas);
        agregar('SUPER_CREDITOS', $filas); return ['clientes' => count($cli), 'facturas' => count($fac)];
    });
}
function getSuperCreditos($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
    $rows = leer('SUPER_CREDITOS'); $hoy = hoy(); $por = []; $cargado = ''; $hasta = ''; $cargadoPor = '';
    foreach ($rows as $r) {
        if ($cargado === '') { $cargado = (string)$r['cargado']; $hasta = (string)$r['hasta']; $cargadoPor = (string)$r['cargado_por']; }
        $k = (string)$r['cliente']; if (!isset($por[$k])) $por[$k] = ['cliente' => $k, 'rut' => '', 'pagadas_n' => 0, 'pagadas_monto' => 0, 'dias_prom' => 0, 'pendientes' => 0, 'pendiente' => 0, 'mas60' => 0, 'mas60n' => 0, 'facturas' => []];
        $o = &$por[$k];
        if ($r['tipo'] === 'CLIENTE') { $o['rut'] = (string)$r['rut']; $o['pagadas_n'] = num($r['pagadas_n']); $o['pagadas_monto'] = num($r['pagadas_monto']); $o['dias_prom'] = num($r['dias_prom']); }
        else { $f = (string)$r['fecha']; $d = $f ? dias_entre($hoy, $f) : 0; $t = num($r['total']); $o['pendientes']++; $o['pendiente'] += $t; if ($d > 60) { $o['mas60'] += $t; $o['mas60n']++; }
            $o['facturas'][] = ['folio' => (string)$r['folio'], 'fecha' => $f, 'total' => $t, 'dias' => $d, 'nota' => (string)$r['nota']]; if (!$o['rut']) $o['rut'] = (string)$r['rut']; }
        unset($o);
    }
    $clientes = array_values($por); foreach ($clientes as &$c) usort($c['facturas'], fn($a, $b) => strcmp($a['fecha'], $b['fecha'])); unset($c);
    usort($clientes, fn($a, $b) => $b['pendiente'] <=> $a['pendiente']);
    return ['cargado' => $cargado, 'hasta' => $hasta, 'cargadoPor' => $cargadoPor, 'clientes' => $clientes, 'hoy' => $hoy, 'total' => array_sum(array_column($clientes, 'pendiente')),
        'mas60' => array_sum(array_column($clientes, 'mas60')), 'facturas' => array_sum(array_column($clientes, 'pendientes'))];
}
