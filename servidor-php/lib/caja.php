<?php
// Bloque 8: caja chica y pozo de monedas. Port de getCajaChica, guardarCajaChica, efectivoCajaChica, borrarCajaChica,
// getPozoMonedas, guardarDepositoMonedas y borrarDepositoMonedas.

/** v430: la caja chica se separa en dos cajas: BODEGA y FABRICA. Cada movimiento lleva su caja; los antiguos sin caja cuentan como BODEGA (v431). */
const CAJAS_CC = ['BODEGA' => 'Bodega', 'FABRICA' => 'Fábrica'];
function asegurar_col_caja(): void {
    static $ok = false; if ($ok) return; $ok = true;
    // v445: además de `caja`, las monedas que se sacan (m500, m100, m50, m10)
    $tiene = [];
    if (es_sqlite()) { foreach (pdo()->query('PRAGMA table_info(`CAJA_CHICA`)') as $c) $tiene[$c['name']] = 1; }
    else foreach (pdo()->query('SHOW COLUMNS FROM `CAJA_CHICA`') as $c) $tiene[$c['Field']] = 1;
    $falta = false;
    foreach (['caja' => 'VARCHAR(255) NULL', 'm500' => 'DECIMAL(18,4) NULL', 'm100' => 'DECIMAL(18,4) NULL', 'm50' => 'DECIMAL(18,4) NULL', 'm10' => 'DECIMAL(18,4) NULL'] as $col => $tipo) {
        if (isset($tiene[$col])) continue; $falta = true;
        pdo()->exec('ALTER TABLE `CAJA_CHICA` ADD COLUMN `' . $col . '` ' . (es_sqlite() ? 'REAL' : $tipo));
    }
    if ($falta) olvidar('CAJA_CHICA');
}
function cc_billetes_contados(string $fecha): array {
    $o = []; foreach (BILLETES as $b) $o[(string)$b] = 0;
    foreach (por_fecha('CONTEO_EFECTIVO', $fecha) as $x) { if ($x['vendedor'] === 'GENERAL' || $x['vendedor'] === HELADOS_USR) continue; foreach (BILLETES as $b) $o[(string)$b] += r0(num($x['b' . $b] ?? 0)); }
    return $o;
}
function cc_monedas_contadas(string $fecha): array {
    $o = []; foreach (MONEDAS as $m) $o[(string)$m] = 0;
    foreach (por_fecha('CONTEO_EFECTIVO', $fecha) as $x) { if ($x['vendedor'] === 'GENERAL' || $x['vendedor'] === HELADOS_USR) continue; foreach (MONEDAS as $m) $o[(string)$m] += r0(num($x['m' . $m] ?? 0)); }
    return $o;
}
function efectivo_dia_cc(string $fecha): array {
    $con = cc_billetes_contados($fecha); $sac = cc_billetes_dia($fecha); $bil = []; $total = 0; $disp = 0;
    foreach ($con as $b => $n) { $bil[$b] = max(0, $n - $sac[$b]); $total += $n * (int)$b; $disp += $bil[$b] * (int)$b; }
    $mc = cc_monedas_contadas($fecha); $ms = cc_monedas_dia($fecha); $mon = []; $mtot = 0;
    foreach ($mc as $m => $n) { $mon[$m] = max(0, $n - $ms[$m]); $mtot += $mon[$m] * (int)$m; }
    return ['total' => $total, 'ya' => cc_dia($fecha), 'disponible' => $disp, 'billetes' => $bil, 'contados' => $con,
        'monedas' => $mon, 'monedasContadas' => $mc, 'monedasDisponible' => $mtot, 'yaMonedas' => array_sum(array_map(fn($n, $m) => $n * (int)$m, $ms, array_keys($ms))),
        'contado' => $total > 0 || array_sum($mc) > 0];
}
function gastos_detalle(string $fecha, string $v): array {
    $o = []; foreach (consultar('GASTOS', ['fecha' => $fecha]) as $g) if ($g['responsable'] === $v) $o[] = ['concepto' => (string)$g['concepto'], 'monto' => r0(num($g['monto'])), 'obs' => (string)$g['obs']];
    return $o;
}
function getCajaChica($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']); asegurar_col_caja();
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'] ?: $u['usuario']; $nom['GENERAL'] = 'General planta';
    $movs = [];
    foreach (leer('CAJA_CHICA') as $x) {
        $m = ['id' => (string)$x['id'], 'fecha' => norm_fecha($x['fecha']), 'tipo' => $x['tipo'], 'fechaGasto' => norm_fecha($x['fecha_gasto']), 'vendedor' => $x['vendedor'] ?: '', 'nombre' => $nom[$x['vendedor']] ?? ($x['vendedor'] ?: ''),
            'monto' => r0(num($x['monto'])), 'obs' => $x['obs'] ?: '', 'por' => $nom[$x['registrado_por']] ?? ($x['registrado_por'] ?: ''), 'registrado' => $x['registrado'] ?: '', 'billetes' => null, 'caja' => isset(CAJAS_CC[$x['caja'] ?? '']) ? $x['caja'] : 'BODEGA'];
        if ($x['tipo'] === 'INGRESO' || $x['tipo'] === 'REPOSICION') $m['billetes'] = ['20000' => r0(num($x['b20000'])), '10000' => r0(num($x['b10000'])), '5000' => r0(num($x['b5000'])), '2000' => r0(num($x['b2000'])), '1000' => r0(num($x['b1000']))];
        if ($x['tipo'] === 'INGRESO' || $x['tipo'] === 'REPOSICION') $m['monedas'] = ['500' => r0(num($x['m500'] ?? 0)), '100' => r0(num($x['m100'] ?? 0)), '50' => r0(num($x['m50'] ?? 0)), '10' => r0(num($x['m10'] ?? 0))];
        if ($x['tipo'] === 'REPOSICION') $m['detalle'] = gastos_detalle($m['fechaGasto'], $m['vendedor']);
        $movs[] = $m;
    }
    $suma = fn($t) => array_sum(array_map(fn($x) => $x['monto'], array_filter($movs, fn($x) => $x['tipo'] === $t)));
    $ing = $suma('INGRESO'); $rep = $suma('REPOSICION'); $gc = $suma('GASTO');
    $repK = []; foreach ($movs as $x) if ($x['tipo'] === 'REPOSICION') { $k = $x['fechaGasto'] . '|' . $x['vendedor']; $repK[$k] = ($repK[$k] ?? 0) + $x['monto']; }
    $desde = suma_dias(hoy(), -60); $gas = [];
    foreach (leer('GASTOS') as $g) { $f = norm_fecha($g['fecha']); if ($f < $desde || !$g['responsable']) continue; $k = $f . '|' . $g['responsable']; $gas[$k] = ($gas[$k] ?? 0) + r0(num($g['monto'])); }
    $pend = [];
    foreach ($gas as $k => $g) { [$f, $v] = explode('|', $k, 2); $falta = $g - ($repK[$k] ?? 0); if ($falta <= 0) continue;
        $pend[] = ['fecha' => $f, 'vendedor' => $v, 'nombre' => $nom[$v] ?? $v, 'gastos' => $g, 'repuesto' => $repK[$k] ?? 0, 'falta' => $falta, 'estado' => estado_dia($f), 'detalle' => gastos_detalle($f, $v)]; }
    usort($pend, fn($a, $b) => strcmp($b['fecha'], $a['fecha']) ?: strcmp($a['nombre'], $b['nombre']));
    // v399: todo agrupado por día (últimos 45 días): gastos de cada vendedor con lo repuesto y lo que falta, gastos de la caja y plata sacada ese día
    $d45 = suma_dias(hoy(), -45); $dias = [];
    $dia = function (string $f) use (&$dias) { if (!isset($dias[$f])) $dias[$f] = ['fecha' => $f, 'vend' => [], 'gastosCaja' => [], 'ingresos' => []]; return $f; };
    foreach (leer('GASTOS') as $g) { $f = norm_fecha($g['fecha']); if ($f < $d45 || !$g['responsable']) continue; $dia($f); $v = $g['responsable'];
        $dias[$f]['vend'][$v] ??= ['vendedor' => $v, 'nombre' => $nom[$v] ?? $v, 'gastos' => 0, 'repuesto' => 0, 'falta' => 0, 'detalle' => [], 'repos' => []];
        $dias[$f]['vend'][$v]['gastos'] += r0(num($g['monto'])); }
    foreach ($movs as $x) {
        if ($x['tipo'] === 'REPOSICION' && $x['fechaGasto'] >= $d45) { $f = $dia($x['fechaGasto']);
            $dias[$f]['vend'][$x['vendedor']] ??= ['vendedor' => $x['vendedor'], 'nombre' => $x['nombre'], 'gastos' => 0, 'repuesto' => 0, 'falta' => 0, 'detalle' => [], 'repos' => []];
            $dias[$f]['vend'][$x['vendedor']]['repuesto'] += $x['monto']; $dias[$f]['vend'][$x['vendedor']]['repos'][] = ['id' => $x['id'], 'monto' => $x['monto'], 'fecha' => $x['fecha'], 'por' => $x['por'], 'billetes' => $x['billetes'], 'monedas' => $x['monedas'] ?? null, 'caja' => $x['caja']]; }
        elseif ($x['tipo'] === 'GASTO' && $x['fechaGasto'] >= $d45) { $f = $dia($x['fechaGasto']); $dias[$f]['gastosCaja'][] = $x; }
        elseif ($x['tipo'] === 'INGRESO' && $x['fecha'] >= $d45) { $f = $dia($x['fecha']); $dias[$f]['ingresos'][] = $x; }
    }
    krsort($dias); $outD = [];
    foreach ($dias as $f => $d) { $vs = []; $tg = 0; $tr = 0; $tf = 0;
        foreach ($d['vend'] as $v => $o) { $o['falta'] = max(0, $o['gastos'] - $o['repuesto']); $o['detalle'] = gastos_detalle($f, $v); $tg += $o['gastos']; $tr += $o['repuesto']; $tf += $o['falta']; $vs[] = $o; }
        usort($vs, fn($a, $b) => strcmp($a['nombre'], $b['nombre']));
        $outD[] = ['fecha' => $f, 'estado' => estado_dia($f), 'gastos' => $tg, 'repuesto' => $tr, 'falta' => $tf, 'vendedores' => $vs, 'gastosCaja' => $d['gastosCaja'],
            'totalGastosCaja' => array_sum(array_map(fn($x) => $x['monto'], $d['gastosCaja'])), 'ingresos' => $d['ingresos'], 'totalIngresos' => array_sum(array_map(fn($x) => $x['monto'], $d['ingresos']))]; }
    usort($movs, fn($a, $b) => strcmp((string)$b['registrado'], (string)$a['registrado']));
    $cajas = []; foreach (array_merge(array_keys(CAJAS_CC), ['']) as $k) {
        $f = array_filter($movs, fn($x) => $x['caja'] === $k); if ($k === '' && !$f) continue;
        $sm = fn($t) => array_sum(array_map(fn($x) => $x['monto'], array_filter($f, fn($x) => $x['tipo'] === $t)));
        $cajas[$k] = ['caja' => $k, 'nombre' => $k === '' ? 'Sin asignar' : CAJAS_CC[$k], 'ingresos' => $sm('INGRESO'), 'repuesto' => $sm('REPOSICION'), 'gastosCaja' => $sm('GASTO'), 'saldo' => $sm('INGRESO') - $sm('REPOSICION') - $sm('GASTO')]; }
    return ['cajas' => $cajas, 'saldo' => $ing - $rep - $gc, 'ingresos' => $ing, 'repuesto' => $rep, 'gastosCaja' => $gc, 'pendientes' => $pend, 'dias' => $outD, 'movimientos' => array_slice($movs, 0, 80)];
}
function guardarCajaChica($token, $tipo = '', $datos = []) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $tipo = strtoupper((string)$tipo); $datos = (array)$datos;
    if (!in_array($tipo, ['INGRESO', 'REPOSICION', 'GASTO'], true)) falla('Tipo de movimiento no válido.');
    $caja = strtoupper(trim((string)($datos['caja'] ?? ''))); if (!isset(CAJAS_CC[$caja])) falla('Elige de qué caja chica es: Bodega o Fábrica.');
    asegurar_col_caja();
    $monto = r0(num($datos['monto'] ?? 0)); $bil = null; $mon = [];
    if ($tipo === 'INGRESO') { $bil = []; $monto = 0;
        foreach (BILLETES as $b) { $c = r0(num(((array)($datos['billetes'] ?? []))[$b] ?? 0)); if ($c < 0) falla('Cantidad de billetes no válida.'); $bil[(string)$b] = $c; $monto += $c * $b; }
        foreach (MONEDAS as $m) { $c = r0(num(((array)($datos['monedas'] ?? []))[$m] ?? 0)); if ($c < 0) falla('Cantidad de monedas no válida.'); $mon[(string)$m] = $c; $monto += $c * $m; } }
    if (!($monto > 0)) falla($tipo === 'INGRESO' ? 'Indica cuántos billetes y monedas de cada tipo saca la caja chica.' : 'Escribe un monto mayor a cero.');
    return con_candado(function () use ($u, $tipo, $datos, $monto, $bil, $mon, $caja) {
        $o = ['caja' => $caja, 'id' => uid(), 'fecha' => hoy(), 'tipo' => $tipo, 'fecha_gasto' => '', 'vendedor' => '', 'monto' => $monto, 'obs' => trim((string)($datos['obs'] ?? '')), 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
        $aviso = '';
        if ($tipo === 'INGRESO') {
            $o['fecha'] = norm_fecha($datos['fecha'] ?? '') ?: hoy(); $e = efectivo_dia_cc($o['fecha']);
            if (!$e['contado']) falla('Primero cuenta y guarda los billetes y monedas de ese día en Efectivo del día: la caja chica se saca de lo contado.');
            foreach (BILLETES as $b) { $k = (string)$b; if ($bil[$k] > $e['billetes'][$k]) falla('Ese día solo quedan ' . $e['billetes'][$k] . ' billete(s) de $' . number_format($b, 0, ',', '.') . ' disponibles (contados ' . $e['contados'][$k] . ($e['contados'][$k] > $e['billetes'][$k] ? ', ya sacados ' . ($e['contados'][$k] - $e['billetes'][$k]) : '') . ').'); }
            foreach (BILLETES as $b) $o['b' . $b] = $bil[(string)$b];
            foreach (MONEDAS as $m) { $k = (string)$m; if ($mon[$k] > $e['monedas'][$k]) falla('Ese día solo quedan ' . $e['monedas'][$k] . ' moneda(s) de $' . number_format($m, 0, ',', '.') . ' disponibles (contadas ' . $e['monedasContadas'][$k] . ').'); $o['m' . $m] = $mon[$k]; }
            if (estado_dia($o['fecha']) === 'CERRADA') falla('El día ' . $o['fecha'] . ' ya está cerrado (su efectivo ya se contó y depositó). Saca la caja chica de un día abierto, o pide a la encargada de rendición o a un administrador que lo reabra.');
        } elseif ($tipo === 'GASTO') {
            if ($o['obs'] === '') falla('Escribe en qué se gastó.'); $o['fecha_gasto'] = norm_fecha($datos['fecha'] ?? '') ?: hoy();
        } else {
            $fg = norm_fecha($datos['fechaGasto'] ?? ''); $v = (string)($datos['vendedor'] ?? ''); if (!$fg || !$v) falla('Elige el día del gasto y quién lo hizo.');
            $gastado = 0; foreach (consultar('GASTOS', ['fecha' => $fg]) as $g) if ($g['responsable'] === $v) $gastado += r0(num($g['monto']));
            $ya = 0; foreach (consultar('CAJA_CHICA', ['fecha_gasto' => $fg]) as $x) if ($x['tipo'] === 'REPOSICION' && $x['vendedor'] === $v) $ya += r0(num($x['monto']));
            if (!$gastado) falla('Ese día no hay gastos registrados para esa persona.');
            if ($monto > $gastado - $ya) falla('Se pueden reponer como máximo $' . number_format($gastado - $ya, 0, ',', '.') . ' (lo que falta de ese día).');
            $o['fecha_gasto'] = $fg; $o['vendedor'] = $v;
            $bt = 0; foreach (BILLETES as $b) { $c = r0(num(((array)($datos['billetes'] ?? []))[$b] ?? 0)); if ($c < 0) falla('Cantidad de billetes no válida.'); $o['b' . $b] = $c; $bt += $c * $b; }
            $mt = 0; foreach (MONEDAS as $m) { $c = r0(num(((array)($datos['monedas'] ?? []))[$m] ?? 0)); if ($c < 0) falla('Cantidad de monedas no válida.'); $o['m' . $m] = $c; $mt += $c * $m; }
            if ($monto - ($bt + $mt) < 0 || $monto - ($bt + $mt) > 9) falla('Los billetes ($' . number_format($bt, 0, ',', '.') . ') y las monedas ($' . number_format($mt, 0, ',', '.') . ') deben sumar lo que se repone ($' . number_format($monto, 0, ',', '.') . ').');
            if (estado_dia($fg) === 'CERRADA') $aviso = 'El día ' . $fg . ' ya está cerrado: la reposición queda anotada con la fecha de hoy y el saldo baja. La rendición cerrada no cambia.';
        }
        agregar('CAJA_CHICA', [$o]); return ['ok' => true, 'id' => $o['id'], 'aviso' => $aviso];
    });
}
function efectivoCajaChica($token, $fecha = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']); $fecha = norm_fecha($fecha) ?: hoy();
    return array_merge(['fecha' => $fecha], efectivo_dia_cc($fecha));
}
function borrarCajaChica($token, $id = '') {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($id) {
        foreach (leer('CAJA_CHICA') as $x) if ((string)$x['id'] === (string)$id) { borrar('CAJA_CHICA', [$x['_row']]); return ['ok' => true]; }
        falla('No se encontró el movimiento.');
    });
}

/* ---------- pozo de monedas ---------- */
function pozo_datos(): array {
    $por = []; foreach (leer('CONTEO_EFECTIVO') as $x) { if ($x['vendedor'] === 'GENERAL') continue; $m = r0(num($x['monedas'])); if ($m > 0) { $f = norm_fecha($x['fecha']); $por[$f] = ($por[$f] ?? 0) + $m; } }
    krsort($por); $entradas = []; foreach ($por as $f => $m) $entradas[] = ['fecha' => (string)$f, 'monto' => $m];
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'] ?: $u['usuario'];
    $deps = []; foreach (leer('POZO_MONEDAS') as $x) if ($x['tipo'] === 'DEPOSITO') $deps[] = ['id' => (string)$x['id'], 'fecha' => norm_fecha($x['fecha']), 'monto' => r0(num($x['monto'])), 'banco' => $x['banco'] ?: '',
        'operacion' => $x['operacion'] ?: '', 'obs' => $x['obs'] ?: '', 'por' => $nom[$x['registrado_por']] ?? ($x['registrado_por'] ?: ''), 'registrado' => $x['registrado'] ?: ''];
    $entro = array_sum(array_column($entradas, 'monto')); $dep = array_sum(array_column($deps, 'monto'));
    // v445: las monedas que se sacan para la caja chica salen del pozo
    $cc = 0; foreach (leer('CAJA_CHICA') as $x) if ($x['tipo'] === 'INGRESO') foreach (MONEDAS as $m) $cc += r0(num($x['m' . $m] ?? 0)) * $m;
    usort($deps, fn($a, $b) => strcmp((string)$b['registrado'], (string)$a['registrado']));
    return ['saldo' => $entro - $dep - $cc, 'entro' => $entro, 'depositado' => $dep, 'cajaChica' => $cc, 'entradas' => array_slice($entradas, 0, 60), 'depositos' => array_slice($deps, 0, 60)];
}
function getPozoMonedas($token) { auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']); return pozo_datos(); }
function guardarDepositoMonedas($token, $datos = []) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']); $datos = (array)$datos; $monto = r0(num($datos['monto'] ?? 0));
    if (!($monto > 0)) falla('Escribe un monto mayor a cero.');
    return con_candado(function () use ($u, $datos, $monto) {
        $p = pozo_datos(); if ($monto > $p['saldo']) falla('En el pozo solo hay $' . number_format($p['saldo'], 0, ',', '.') . ' en monedas.');
        $o = ['id' => uid(), 'fecha' => norm_fecha($datos['fecha'] ?? '') ?: hoy(), 'tipo' => 'DEPOSITO', 'monto' => $monto, 'banco' => strtoupper((string)($datos['banco'] ?? '')), 'operacion' => trim((string)($datos['operacion'] ?? '')),
            'obs' => trim((string)($datos['obs'] ?? '')), 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
        agregar('POZO_MONEDAS', [$o]); return ['ok' => true, 'id' => $o['id']];
    });
}
function borrarDepositoMonedas($token, $id = '') {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($id) {
        foreach (leer('POZO_MONEDAS') as $x) if ((string)$x['id'] === (string)$id) { borrar('POZO_MONEDAS', [$x['_row']]); return ['ok' => true]; }
        falla('No se encontró el depósito.');
    });
}
