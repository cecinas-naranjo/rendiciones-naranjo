<?php
// Bloque 6: créditos de la planilla de control, RUT de clientes, cheques en cartera, notas de crédito por emitir,
// historial de créditos y boletas sin cliente. Port de cargarCreditos, vincularRut, reintentarRut, listarCheques, marcarCheque,
// listarNotasCredito, marcarNotaEmitida, historialCreditos, listarBoletasSinCliente y asignarVendedor.
// La «planilla única de créditos» y la «planilla por cobrar» (Google Sheets) NO se portan.

/** PAGADO = pagado según la planilla. APARTE = incobrable o cheque protestado (la planilla los deja fuera de lo por cobrar). */
function cred_cerrado($e): bool { return in_array((string)$e, ['PAGADO', 'APARTE'], true); }
/** Columnas que se agregaron después a CREDITOS_CARGA (registro de créditos). Se crean solas la primera vez. */
function asegurar_cols_creditos(): void {
    static $ok = false; if ($ok) return; $ok = true; $agrego = false;
    foreach (['base', 'cheque_numero', 'cheque_banco', 'cheque_fecha'] as $col) {
        if (es_sqlite()) { $hay = false; foreach (pdo()->query('PRAGMA table_info(`CREDITOS_CARGA`)') as $c) if ($c['name'] === $col) $hay = true; }
        else $hay = (bool)pdo()->query("SHOW COLUMNS FROM `CREDITOS_CARGA` LIKE '$col'")->fetch();
        if (!$hay) { pdo()->exec("ALTER TABLE `CREDITOS_CARGA` ADD COLUMN `$col` VARCHAR(255) NULL"); $agrego = true; }
    }
    if ($agrego) olvidar('CREDITOS_CARGA');
}
function tipo_doc_txt($t): string { return preg_match('/bol/i', (string)$t) ? 'Boleta Electrónica' : 'Factura Electrónica'; }
function clave_credito(string $tipo, string $folio, $cliente): string {
    return folio_key($tipo, preg_match('/^\d+$/', $folio) ? $folio : $folio . '·' . substr(norm_txt($cliente), 0, 24));
}
function dv_rut(string $n): string { $s = 0; $m = 2; foreach (array_reverse(str_split($n)) as $ch) { $s += (int)$ch * $m; $m = $m === 7 ? 2 : $m + 1; } $r = 11 - ($s % 11); return $r === 11 ? '0' : ($r === 10 ? 'K' : (string)$r); }

/** Pone RUT a los créditos cargados que no lo tienen: por folio en los documentos del DTE y por nombre (alias / razón social). */
function resolver_rut(): int {
    $docs = []; foreach (leer('DOCUMENTOS') as $d) if (rut_norm($d['rut'])) $docs[$d['folio_key']] = $d;
    $cl = []; $alias = []; $clientes = leer('CLIENTES');
    foreach ($clientes as $c) { $k = rut_norm($c['rut']); if (!$k) continue; $cl[$k] = $c; $alias[norm_txt($c['razon_social'])] = $k; foreach (lista_alias($c['alias']) as $a) $alias[$a] = $k; }
    $nuevos = []; $n = 0;
    $aprender = function ($x, $k) use (&$alias, &$nuevos) { $a = norm_txt($x['cliente_excel']); if ($a !== '' && ($alias[$a] ?? null) !== $k) { $alias[$a] = $k; $nuevos[$k][$a] = 1; } };
    foreach (leer('CREDITOS_CARGA') as $x) {
        if (rut_norm($x['rut'])) { if (isset($cl[rut_norm($x['rut'])])) $aprender($x, rut_norm($x['rut'])); continue; }
        $d = $docs[$x['folio_key']] ?? null; $porNombre = $alias[norm_txt($x['cliente_excel'])] ?? null;
        $k = $d ? rut_norm($d['rut']) : $porNombre; if (!$k) continue;
        cambiar('CREDITOS_CARGA', $x['_row'], ['rut' => rut_fmt($k)]); $n++; $aprender($x, $k);
    }
    foreach ($nuevos as $k => $as) { $c = $cl[$k] ?? null; if (!$c) continue;
        $al = array_values(array_unique(array_merge(lista_alias($c['alias']), array_keys($as))));
        cambiar('CLIENTES', $c['_row'], ['alias' => implode('|', $al)]); }
    return $n;
}
function sin_rut_clientes(array $sin): array {
    $m = []; foreach ($sin as $x) { $k = norm_txt($x['cliente_excel']); if (!isset($m[$k])) $m[$k] = ['alias' => $k, 'cliente' => $x['cliente_excel'], 'docs' => 0, 'monto' => 0]; $m[$k]['docs']++; $m[$k]['monto'] += num($x['monto']); }
    $o = array_values($m); usort($o, fn($a, $b) => $b['monto'] <=> $a['monto']); return $o;
}
/** filas = créditos de la planilla de control (formato antiguo: monto = crédito completo, estado CREDITO|CHEQUE)
 *  o del «Registro de créditos» (opc.registro = true; monto = saldo que queda por cobrar, estado CREDITO|CHEQUE|PAGADO|APARTE).
 *  Con el registro la planilla manda: lo que viene PAGADO cierra el crédito que estaba abierto (no se agrega si no existía),
 *  APARTE (incobrable / cheque protestado) sale de lo por cobrar y un crédito abierto de nuevo se reabre.
 *  opc.base = fecha de la planilla: los cobros de la app hechos hasta ese día ya están dentro de su saldo y no se descuentan otra vez. */
function cargarCreditos($token, $filas = [], $opc = []) {
    auth($token, ['RENDICION', 'SUPERVISOR']); asegurar_cols_creditos();
    $registro = is_array($opc) && !empty($opc['registro']); $base = $registro ? (norm_fecha($opc['base'] ?? '') ?: '') : '';
    return con_candado(function () use ($filas, $registro, $base) {
        $ex = []; foreach (leer('CREDITOS_CARGA') as $x) $ex[$x['folio_key']] = $x;
        $docs = []; foreach (leer('DOCUMENTOS') as $d) $docs[$d['folio_key']] = $d;
        $nuevos = []; $vistos = []; $actualizados = 0; $saltados = 0; $duplicados = 0; $cerrados = 0; $sinCambios = 0; $reabiertos = 0; $aparte = 0; $pagadasSinRegistro = 0;
        foreach ((array)$filas as $f) {
            $tipo = tipo_doc_txt($f['tipo'] ?? ''); $folio = trim((string)($f['folio'] ?? '')); $monto = (int)round(num($f['monto'] ?? 0));
            $estIn = (string)($f['estado'] ?? '');
            if ($folio === '' || trim((string)($f['cliente'] ?? '')) === '') { $saltados++; continue; }
            $key = clave_credito($tipo, $folio, $f['cliente'] ?? ''); $d = $docs[$key] ?? null; $p = $ex[$key] ?? null;
            if ($registro && ($estIn === 'PAGADO' || $estIn === 'APARTE')) {         // la planilla lo da por cerrado
                if (!$p) { $pagadasSinRegistro++; continue; }
                if ((string)$p['estado'] !== $estIn) { cambiar('CREDITOS_CARGA', $p['_row'], ['estado' => $estIn, 'base' => $base, 'obs' => $estIn === 'APARTE' ? substr((string)($f['obs'] ?? ''), 0, 250) : (string)$p['obs'], 'cargado' => ahora()]); $ex[$key]['estado'] = $estIn; if ($estIn === 'APARTE') $aparte++; else $cerrados++; }
                continue;
            }
            if ($monto <= 0) { $saltados++; continue; }
            if (isset($vistos[$key])) { $duplicados++; continue; }
            $vistos[$key] = true;
            $o = ['folio_key' => $key, 'rut' => $d && rut_norm($d['rut']) ? rut_fmt($d['rut']) : '', 'cliente_excel' => trim((string)($f['cliente'] ?? '')), 'tipo' => $tipo, 'folio' => $folio,
                'fecha' => (string)($f['fecha'] ?? ''), 'monto' => $monto, 'condicion' => num($f['condicion'] ?? 0) ?: '', 'vendedor' => trim((string)($f['vendedor'] ?? '')),
                'estado' => $estIn === 'CHEQUE' ? 'CHEQUE' : 'CREDITO', 'recepcion' => substr((string)($f['recepcion'] ?? ''), 0, 10), 'metodo' => (string)($f['metodo'] ?? ''),
                'obs' => (string)($f['obs'] ?? ''), 'cargado' => ahora(), 'base' => $base,
                'cheque_numero' => $registro ? substr(trim((string)($f['chequeNumero'] ?? '')), 0, 60) : '', 'cheque_banco' => $registro ? strtoupper(substr(trim((string)($f['chequeBanco'] ?? '')), 0, 60)) : '',
                'cheque_fecha' => $registro ? substr((string)($f['chequeFecha'] ?? ''), 0, 10) : ''];
            if ($p) {
                if (rut_norm($p['rut'])) $o['rut'] = $p['rut'];
                if ((string)$p['estado'] === 'PAGADO' || (string)$p['estado'] === 'APARTE') { if (!$registro) continue; $reabiertos++; }
                if (!$registro) $o['cargado'] = $p['cargado'];
                else {                                                                            // sin cambios: no se toca ni se cuenta
                    $igual = true; foreach (['monto', 'estado', 'vendedor', 'fecha', 'obs', 'base', 'cheque_numero', 'cheque_banco', 'cheque_fecha', 'recepcion', 'metodo'] as $c)
                        if ((string)($c === 'monto' ? (int)round(num($p[$c])) : $p[$c]) !== (string)$o[$c]) { $igual = false; break; }
                    if ($igual) { $sinCambios++; continue; }
                }
                actualizar('CREDITOS_CARGA', $p['_row'], $o); $actualizados++; $ex[$key] = array_merge($p, $o);
            } else { $nuevos[] = $o; $ex[$key] = $o; }
        }
        if ($nuevos) agregar('CREDITOS_CARGA', $nuevos);
        $resueltos = resolver_rut();
        $todos = leer('CREDITOS_CARGA'); $sin = array_values(array_filter($todos, fn($x) => !rut_norm($x['rut']) && !cred_cerrado($x['estado'])));
        return ['nuevos' => count($nuevos), 'actualizados' => $actualizados, 'saltados' => $saltados, 'duplicados' => $duplicados, 'conRut' => count($todos) - count($sin),
            'sinRut' => count($sin), 'resueltos' => $resueltos, 'sinRutClientes' => sin_rut_clientes($sin),
            'cerrados' => $cerrados, 'sinCambios' => $sinCambios, 'reabiertos' => $reabiertos, 'aparte' => $aparte, 'pagadasSinRegistro' => $pagadasSinRegistro];
    });
}
function vincularRut($token, $alias = '', $rut = '', $razon = '') {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    $k = rut_norm($rut); if (strlen($k) < 8) falla('El RUT no parece válido.');
    return con_candado(function () use ($alias, $k, $razon) {
        $a = norm_txt($alias); $c = null; foreach (leer('CLIENTES') as $x) if (rut_norm($x['rut']) === $k) { $c = $x; break; }
        if (!$c) agregar('CLIENTES', [['rut' => rut_fmt($k), 'razon_social' => trim((string)($razon ?: $alias)), 'condicion' => '', 'vendedor' => '', 'alias' => $a, 'actualizado' => ahora()]]);
        else cambiar('CLIENTES', $c['_row'], ['alias' => implode('|', array_values(array_unique(array_merge(lista_alias($c['alias']), [$a]))))]);
        $n = 0; foreach (leer('CREDITOS_CARGA') as $x) if (!rut_norm($x['rut']) && norm_txt($x['cliente_excel']) === $a) { cambiar('CREDITOS_CARGA', $x['_row'], ['rut' => rut_fmt($k)]); $n++; }
        return ['documentos' => $n];
    });
}
function reintentarRut($token) {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    return con_candado(function () {
        $n = resolver_rut(); $sin = array_values(array_filter(leer('CREDITOS_CARGA'), fn($x) => !rut_norm($x['rut']) && !cred_cerrado($x['estado'])));
        return ['resueltos' => $n, 'sinRut' => count($sin), 'sinRutClientes' => sin_rut_clientes($sin)];
    });
}
function asignarVendedor($token, $folio_key = '', $vendedor = '') {
    auth($token, ['RENDICION', 'SUPERVISOR']);
    return con_candado(function () use ($folio_key, $vendedor) {
        $d = null; foreach (consultar('DOCUMENTOS', ['folio_key' => (string)$folio_key]) as $x) { $d = $x; break; }
        if (!$d) falla('Documento no encontrado');
        cambiar('DOCUMENTOS', $d['_row'], ['vendedor' => (string)$vendedor]); return true;
    });
}

/* ---------- cheques en cartera ---------- */
function cheques_todos(): array {
    $hoy = hoy(); $est = []; foreach (leer('CHEQUES_ESTADO') as $e) $est[$e['clave']] = $e;
    $docs = []; foreach (leer('DOCUMENTOS') as $d) $docs[$d['folio_key']] = $d;
    $maestro = []; foreach (leer('CLIENTES') as $c) $maestro[rut_norm($c['rut'])] = $c;
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'];
    $razon = function ($rut, $otro) use ($maestro) { $m = $rut ? ($maestro[rut_norm($rut)] ?? null) : null; return $m ? $m['razon_social'] : ($otro ?: ''); };
    $out = [];
    $poner = function ($clave, array $o) use (&$out, $est, $hoy) {
        $e = $est[$clave] ?? []; $o['clave'] = $clave; $o['estado'] = $e['estado'] ?? 'CARTERA'; $o['fechaEstado'] = $e['fecha'] ?? ''; $o['obsEstado'] = $e['obs'] ?? '';
        $o['fechaCheque'] = !empty($o['fechaCheque']) ? substr((string)$o['fechaCheque'], 0, 10) : ''; $o['monto'] = (int)round(num($o['monto']));
        $o['aFecha'] = (bool)($o['fechaCheque'] && $o['fechaCheque'] > $hoy); $out[] = $o; };
    foreach (leer('PAGOS') as $x) { if ($x['forma'] !== 'CHEQUE') continue; $d = $docs[$x['folio_key']] ?? [];
        $poner('V|' . $x['id'], ['origen' => 'Venta', 'rut' => !empty($d['rut']) ? rut_fmt($d['rut']) : '', 'cliente' => $razon($d['rut'] ?? '', $d['cliente'] ?? ''),
            'documento' => trim(str_replace(' Electrónica', '', $d['tipo'] ?? '') . ' ' . ($d['folio'] ?? '')), 'monto' => $x['monto'], 'numero' => $x['cheque_numero'] ?: '', 'banco' => $x['banco'] ?: '',
            'recibido' => dia_rinde((string)$x['fecha'], (string)$x['vendedor']), 'fechaCheque' => $x['cheque_fecha'], 'vendedor' => $nom[$x['vendedor']] ?? $x['vendedor'], 'titular' => $x['cheque_titular'] ?: '']); }
    foreach (leer('COBRANZA') as $x) { if ($x['forma'] !== 'CHEQUE') continue; $d = $docs[$x['folio_key']] ?? []; $rut = $x['rut'] ?: ($d['rut'] ?? '');
        $poner('C|' . $x['id'], ['origen' => 'Cobranza', 'rut' => $rut ? rut_fmt($rut) : '', 'cliente' => $razon($rut, $x['cliente']), 'documento' => $x['folio'] ? 'Folio ' . $x['folio'] : 'Cobranza',
            'monto' => $x['monto'], 'numero' => $x['cheque_numero'] ?: '', 'banco' => $x['banco'] ?: '', 'recibido' => dia_rinde((string)$x['fecha'], (string)$x['vendedor']), 'fechaCheque' => $x['cheque_fecha'],
            'vendedor' => $nom[$x['vendedor']] ?? $x['vendedor'], 'titular' => $x['cheque_titular'] ?: '']); }
    foreach (leer('CREDITOS_CARGA') as $x) { if ((string)$x['estado'] !== 'CHEQUE') continue;
        $poner('P|' . $x['folio_key'], ['origen' => 'Planilla de control', 'rut' => $x['rut'] ? rut_fmt($x['rut']) : '', 'cliente' => $razon($x['rut'], $x['cliente_excel']),
            'documento' => trim(str_replace(' Electrónica', '', (string)$x['tipo']) . ' ' . $x['folio']), 'monto' => $x['monto'], 'numero' => (string)($x['cheque_numero'] ?? ''), 'banco' => (string)($x['cheque_banco'] ?? ''), 'recibido' => (string)$x['recepcion'],
            'fechaCheque' => (string)($x['cheque_fecha'] ?? ''), 'vendedor' => $x['vendedor'] ?: '', 'titular' => '', 'obs' => $x['metodo'] ?: '']); }
    $numP = []; foreach ($out as $o) if (strpos($o['clave'], 'P|') === 0 && ltrim(trim((string)$o['numero']), '0') !== '') $numP[ltrim(trim((string)$o['numero']), '0')] = true;
    foreach (cheques_cargados() as $k => $x) {                               // cheques cargados desde la planilla de cheques (no tocan deudas)
        if (isset($numP[ltrim(trim((string)($x['numero'] ?? '')), '0')]) && ltrim(trim((string)($x['numero'] ?? '')), '0') !== '') continue;   // v433: el mismo cheque ya sale como crédito del registro
        $esRut = (bool)preg_match('/^\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]$/', trim((string)($x['cliente'] ?? ''))); $rutX = $esRut ? trim($x['cliente']) : '';
        $poner('X|' . $k, ['origen' => 'Planilla de cheques', 'rut' => $rutX ? rut_fmt($rutX) : '', 'cliente' => $esRut ? $razon($rutX, $rutX) : (string)($x['cliente'] ?? ''), 'documento' => $x['folios'] ? 'Folio ' . $x['folios'] : 'Cheque',
            'monto' => $x['monto'], 'numero' => (string)($x['numero'] ?? ''), 'banco' => (string)($x['banco'] ?? ''), 'recibido' => (string)($x['recibido'] ?? ''),
            'fechaCheque' => (string)($x['fechaCheque'] ?? ''), 'vendedor' => '', 'titular' => '', 'obs' => (string)($x['empresa'] ?? '')]);
    }
    return $out;
}
/** Cheques cargados desde la planilla (clave => datos). Se guardan en _config; no cambian saldos ni deudas. */
function cheques_cargados(): array { return json_decode((string)config_leer('CHEQUES_CARGADOS'), true) ?: []; }
/** filas = [{empresa, recibido, cliente, monto, fechaCheque, banco, numero, folios, estado: CARTERA|PROTESTADO}]. Recargar no duplica (misma clave = se reemplaza).
 *  Con aplicar=false solo cuenta. Un cheque ya marcado COBRADO en la app no se vuelve a cartera. */
function cargarChequesCartera($token, $filas = [], $aplicar = false, $opc = []) {
    $completa = is_array($opc) && !empty($opc['completa']);   // v433: la hoja trae TODOS los cheques; los que ya no vienen en cartera se dan por cobrados
    $u = auth($token, ['RENDICION', 'SUPERVISOR']);
    $filas = is_array($filas) ? $filas : []; if (count($filas) > 1500) falla('Son demasiados cheques de una vez (máximo 1.500).');
    $nuevos = []; $prot = []; $descartados = [];
    foreach ($filas as $f) {
        $monto = (int)round(num($f['monto'] ?? 0)); $cli = trim((string)($f['cliente'] ?? ''));
        if ($monto <= 0 || $cli === '') { $descartados[] = ($cli ?: 'sin nombre') . ': falta monto o cliente'; continue; }
        $rec = norm_fecha($f['recibido'] ?? '') ?: ''; $fc = norm_fecha($f['fechaCheque'] ?? '') ?: '';
        $x = ['empresa' => trim((string)($f['empresa'] ?? '')), 'recibido' => $rec, 'cliente' => $cli, 'monto' => $monto, 'fechaCheque' => $fc, 'banco' => strtoupper(trim((string)($f['banco'] ?? ''))),
              'numero' => trim((string)($f['numero'] ?? '')), 'folios' => trim((string)($f['folios'] ?? ''))];
        $k = substr(md5(implode('|', [$x['numero'], $monto, $rec, $fc, strtoupper($cli), $x['folios']])), 0, 12);
        $nuevos[$k] = $x; if (strtoupper((string)($f['estado'] ?? '')) === 'PROTESTADO') $prot[] = 'X|' . $k;
    }
    $ya = cheques_cargados(); $repetidos = count(array_intersect_key($nuevos, $ya));
    $estX = []; foreach (leer('CHEQUES_ESTADO') as $e) $estX[$e['clave']] = true;
    $seCobraron = []; if ($completa) foreach ($ya as $k => $x) if (!isset($nuevos[$k]) && !isset($estX['X|' . $k])) $seCobraron[] = 'X|' . $k;
    $res = ['aplicado' => false, 'cobrados' => count($seCobraron), 'total' => count($nuevos), 'nuevos' => count($nuevos) - $repetidos, 'yaEstaban' => $repetidos, 'protestados' => count($prot),
            'monto' => array_sum(array_column($nuevos, 'monto')), 'descartados' => $descartados];
    if (!$aplicar) return $res;
    con_candado(function () use ($nuevos, $prot, $u, $seCobraron) {
        $cur = cheques_cargados(); foreach ($nuevos as $k => $x) $cur[$k] = $x; config_guardar('CHEQUES_CARGADOS', json_encode($cur, JSON_UNESCAPED_UNICODE));
        $ex = []; foreach (leer('CHEQUES_ESTADO') as $e) $ex[$e['clave']] = true; $filasEst = [];
        foreach ($prot as $c) if (!isset($ex[$c])) $filasEst[] = ['clave' => $c, 'estado' => 'PROTESTADO', 'fecha' => hoy(), 'registrado_por' => $u['usuario'], 'registrado' => ahora(), 'obs' => 'Según planilla de cheques'];
        foreach ($seCobraron as $c) if (!isset($ex[$c])) $filasEst[] = ['clave' => $c, 'estado' => 'COBRADO', 'fecha' => hoy(), 'registrado_por' => $u['usuario'], 'registrado' => ahora(), 'obs' => 'Cobrado según planilla'];
        if ($filasEst) agregar('CHEQUES_ESTADO', $filasEst);
    });
    error_log('cargarChequesCartera por ' . $u['usuario'] . ': ' . count($nuevos) . ' cheques');
    $res['aplicado'] = true; return $res;
}
function listarCheques($token, $recDesde = '', $recHasta = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
    $hoy = hoy();
    if ($recDesde !== '' && $recHasta !== '') {          // v379: cheques RECIBIDOS en un período (todos los estados), para el detalle por día
        $a = norm_fecha($recDesde); $b = norm_fecha($recHasta);
        if (!$a || !$b || $a > $b) falla('Elige un período válido.');
        if (suma_dias($a, 400) < $b) falla('El período puede ser de hasta 13 meses.');
        $xs = array_values(array_filter(cheques_todos(), fn($c) => ($c['recibido'] ?? '') !== '' && substr((string)$c['recibido'], 0, 10) >= $a && substr((string)$c['recibido'], 0, 10) <= $b));
        usort($xs, fn($p, $q) => strcmp((string)$p['recibido'], (string)$q['recibido']) ?: strcmp((string)$p['cliente'], (string)$q['cliente']));
        return ['hoy' => $hoy, 'cheques' => $xs, 'desde' => $a, 'hasta' => $b];
    }
    $desde = suma_dias($hoy, -45);
    $xs = array_values(array_filter(cheques_todos(), fn($c) => $c['estado'] !== 'COBRADO' || (string)$c['fechaEstado'] >= $desde));
    usort($xs, fn($p, $q) => strcmp($p['fechaCheque'] ?: $p['recibido'] ?: '', $q['fechaCheque'] ?: $q['recibido'] ?: ''));
    return ['hoy' => $hoy, 'cheques' => $xs];
}
function marcarCheque($token, $claves = [], $estado = '', $fecha = '', $obs = '') {
    $u = auth($token, ['RENDICION', 'SUPERVISOR']);
    $estado = strtoupper((string)$estado); if (!in_array($estado, ['COBRADO', 'PROTESTADO', 'CARTERA'], true)) falla('Estado de cheque no válido.');
    $claves = array_values(array_filter(array_map('strval', (array)$claves), fn($x) => $x !== '')); if (!$claves) falla('Marca al menos un cheque.');
    return con_candado(function () use ($u, $claves, $estado, $fecha, $obs) {
        $ex = []; foreach (leer('CHEQUES_ESTADO') as $e) $ex[$e['clave']] = $e;
        $nuevos = []; $borrar = [];
        foreach ($claves as $k) {
            $fila = ['clave' => $k, 'estado' => $estado, 'fecha' => $fecha ?: hoy(), 'registrado_por' => $u['usuario'], 'registrado' => ahora(), 'obs' => (string)$obs];
            if ($estado === 'CARTERA') { if (isset($ex[$k])) $borrar[] = $ex[$k]['_row']; continue; }
            if (isset($ex[$k])) actualizar('CHEQUES_ESTADO', $ex[$k]['_row'], $fila); else $nuevos[] = $fila;
        }
        if ($nuevos) agregar('CHEQUES_ESTADO', $nuevos);
        if ($borrar) borrar('CHEQUES_ESTADO', $borrar);
        return ['ok' => true, 'cantidad' => count($claves)];
    });
}

/* ---------- notas de crédito por emitir ---------- */
/** Filas de notas de crédito anotadas por los vendedores (líneas NOTA_CREDITO de PAGOS) entre dos fechas, con su estado. */
function nc_filas(string $desde, string $hasta): array {
    $docs = []; foreach (leer('DOCUMENTOS') as $d) $docs[$d['folio_key']] = $d;
    $nom = []; foreach (leer('USUARIOS') as $u) $nom[$u['usuario']] = $u['nombre'] ?: $u['usuario'];
    $em = []; foreach (leer('NC_EMITIDAS') as $e) $em[$e['clave']] = $e;
    $rep = []; $filas = [];
    foreach (leer('PAGOS') as $p) {
        if ($p['forma'] !== 'NOTA_CREDITO') continue;
        $f = norm_fecha($p['fecha']); $monto = (int)round(num($p['monto']));
        $base = $p['folio_key'] . '|' . $monto; $rep[$base] = ($rep[$base] ?? 0) + 1; $n = $rep[$base];
        if ($f < $desde || $f > $hasta) continue;
        $d = $docs[$p['folio_key']] ?? []; $clave = 'NC|' . $base . '|' . $n; $e = $em[$clave] ?? null;
        $filas[] = ['clave' => $clave, 'fecha' => $f, 'vendedor' => $nom[$p['vendedor']] ?? ($p['vendedor'] ?: ''), 'documento' => $d['tipo'] ?? '', 'folio' => $d['folio'] ?? '', 'rut' => $d['rut'] ?? '',
            'cliente' => $d['cliente'] ?? '(sin cliente)', 'monto' => $monto, 'nota' => $p['referencia'] ?: '', 'estado' => $e ? 'EMITIDA' : 'POR_EMITIR',
            'ncFolio' => $e ? (string)$e['nc_folio'] : '', 'fechaEmision' => $e ? norm_fecha($e['fecha']) : ''];
    }
    usort($filas, fn($a, $b) => strcmp((string)$a['cliente'], (string)$b['cliente']) ?: strcmp($a['fecha'], $b['fecha']) ?: strcmp((string)$a['folio'], (string)$b['folio']));
    return $filas;
}
function nc_dte_leer(): array { return json_decode((string)config_leer('NC_DTE'), true) ?: []; }
function listarNotasCredito($token, $desde = '', $hasta = '') {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
    $desde = norm_fecha($desde); $hasta = norm_fecha($hasta);
    if (!$desde || !$hasta || $desde > $hasta) falla('Elige un período válido.');
    if (suma_dias($desde, 400) < $hasta) falla('El período puede ser de hasta 13 meses.');
    // v477: NC emitidas en Mi DTE (subidas a fin de mes) que ningún vendedor había anotado, con fecha dentro del período
    $sin = [];
    foreach (nc_dte_leer() as $x) if (empty($x['claves']) && $x['fecha'] >= $desde && $x['fecha'] <= $hasta) $sin[] = $x;
    usort($sin, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: strcmp((string)$a['folio'], (string)$b['folio']));
    return ['desde' => $desde, 'hasta' => $hasta, 'filas' => nc_filas($desde, $hasta), 'sinAnotar' => $sin];
}
/** Une cada NC emitida en Mi DTE con las notas por emitir del mismo RUT: una sola línea con el mismo monto o varias que sumen justo. */
function nc_calzar(array $ncs, array $pend): array {
    $porRut = []; foreach ($pend as $i => $p) $porRut[rut_cuerpo($p['rut'])][] = $i;
    $usado = []; $res = [];
    usort($ncs, fn($a, $b) => strcmp($a['fecha'], $b['fecha']) ?: strcmp($a['folio'], $b['folio']));
    foreach ($ncs as $n) {
        $r = rut_cuerpo($n['rut']); $cand = array_values(array_filter($porRut[$r] ?? [], fn($i) => empty($usado[$i]))); $sel = null; $amb = false;
        if ($r !== '' && $cand) {
            foreach ($cand as $i) if ($pend[$i]['monto'] === $n['total']) { $sel = [$i]; break; }
            if (!$sel && count($cand) >= 2 && count($cand) <= 16) {
                $sols = []; $busca = function ($k, $resta, $acum) use (&$busca, &$sols, $cand, $pend) {
                    if (count($sols) > 1) return;
                    if ($resta === 0 && $acum) { $sols[] = $acum; return; }
                    if ($k >= count($cand) || $resta < 0) return;
                    $busca($k + 1, $resta - $pend[$cand[$k]]['monto'], array_merge($acum, [$cand[$k]]));
                    $busca($k + 1, $resta, $acum);
                };
                $busca(0, $n['total'], []);
                if (count($sols) === 1) $sel = $sols[0]; elseif (count($sols) > 1) $amb = true;
            }
        }
        if ($sel) foreach ($sel as $i) $usado[$i] = 1;
        $res[] = $n + ['claves' => $sel ? array_map(fn($i) => $pend[$i]['clave'], $sel) : [], 'ambigua' => $amb];
    }
    return $res;
}
function rut_cuerpo($r): string { $d = preg_replace('/[^0-9kK]/', '', (string)$r); if ($d === '') return ''; return ltrim(strtoupper(substr($d, 0, -1)), '0'); }
/** v477: sube las notas de crédito emitidas en Mi DTE (Ventas Diarias de fin de mes). NO crea documentos ni cambia ninguna venta: solo las guarda y marca como emitidas las anotadas que calzan. */
function cargarNCEmitidas($token, $filas = [], $aplicar = false) {
    $u = auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    $ncs = []; $malas = 0;
    foreach ((array)$filas as $f) {
        $folio = ltrim(preg_replace('/\D/', '', (string)($f['folio'] ?? '')), '0'); $fecha = norm_fecha($f['fecha'] ?? ''); $total = (int)round(num($f['total'] ?? 0));
        if ($folio === '' || !$fecha || $total <= 0) { $malas++; continue; }
        $ncs[$folio] = ['folio' => $folio, 'fecha' => $fecha, 'rut' => trim((string)($f['rut'] ?? '')), 'cliente' => trim((string)($f['cliente'] ?? '')), 'total' => $total];
    }
    if (!$ncs) falla('No encontré notas de crédito en el archivo. Sube el informe «Ventas Diarias» de Mi DTE del día o los días en que las emitieron.');
    $ncs = array_values($ncs); $minF = min(array_column($ncs, 'fecha')); $maxF = max(array_column($ncs, 'fecha'));
    $go = function () use ($u, $ncs, $aplicar, $minF, $maxF, $malas) {
        $previas = nc_dte_leer(); $ya = [];
        foreach ($previas as $k => $x) if (!empty($x['claves'])) $ya[$k] = 1;
        $nuevas = array_values(array_filter($ncs, fn($n) => empty($ya[$n['folio']])));
        $pend = array_values(array_filter(nc_filas(suma_dias($minF, -150), $maxF), fn($x) => $x['estado'] === 'POR_EMITIR'));
        $res = nc_calzar($nuevas, $pend);
        $calzan = array_values(array_filter($res, fn($x) => $x['claves'])); $sin = array_values(array_filter($res, fn($x) => !$x['claves']));
        $lineas = 0; foreach ($calzan as $c) $lineas += count($c['claves']);
        if ($aplicar) {
            $ex = []; foreach (leer('NC_EMITIDAS') as $e) $ex[$e['clave']] = $e; $nu = [];
            foreach ($calzan as $c) foreach ($c['claves'] as $k) {
                $fila = ['clave' => $k, 'nc_folio' => $c['folio'], 'fecha' => $c['fecha'], 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
                if (isset($ex[$k])) actualizar('NC_EMITIDAS', $ex[$k]['_row'], $fila); else $nu[] = $fila;
            }
            if ($nu) agregar('NC_EMITIDAS', $nu);
            foreach ($res as $x) $previas[$x['folio']] = ['folio' => $x['folio'], 'fecha' => $x['fecha'], 'rut' => $x['rut'], 'cliente' => $x['cliente'], 'total' => $x['total'], 'claves' => $x['claves'], 'cargada' => ahora(), 'por' => $u['usuario']];
            config_guardar('NC_DTE', json_encode($previas, JSON_UNESCAPED_UNICODE));
        }
        $ver = fn($x) => ['folio' => $x['folio'], 'fecha' => $x['fecha'], 'cliente' => $x['cliente'], 'rut' => $x['rut'], 'total' => $x['total'], 'lineas' => count($x['claves']), 'ambigua' => $x['ambigua']];
        return ['aplicado' => (bool)$aplicar, 'total' => count($ncs), 'yaEstaban' => count($ncs) - count($nuevas), 'calzan' => array_map($ver, $calzan), 'lineasMarcadas' => $lineas,
            'sinAnotar' => array_map($ver, $sin), 'porEmitirRestantes' => count($pend) - $lineas, 'filasInvalidas' => $malas, 'desde' => $minF, 'hasta' => $maxF];
    };
    return $aplicar ? con_candado($go) : $go();
}
function marcarNotaEmitida($token, $claves = [], $ncFolio = '', $fecha = '') {
    $u = auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN']);
    $claves = array_values(array_filter(array_map('strval', (array)$claves), fn($x) => $x !== '')); if (!$claves) falla('Marca al menos una nota de crédito.');
    $ncFolio = ltrim(preg_replace('/\D/', '', (string)$ncFolio), '0');
    return con_candado(function () use ($u, $claves, $ncFolio, $fecha) {
        $ex = []; foreach (leer('NC_EMITIDAS') as $e) $ex[$e['clave']] = $e;
        $nuevos = []; $borrar = [];
        foreach ($claves as $k) {
            if ($ncFolio === '') { if (isset($ex[$k])) $borrar[] = $ex[$k]['_row']; continue; }
            $fila = ['clave' => $k, 'nc_folio' => $ncFolio, 'fecha' => norm_fecha($fecha) ?: hoy(), 'registrado_por' => $u['usuario'], 'registrado' => ahora()];
            if (isset($ex[$k])) actualizar('NC_EMITIDAS', $ex[$k]['_row'], $fila); else $nuevos[] = $fila;
        }
        if ($nuevos) agregar('NC_EMITIDAS', $nuevos);
        if ($borrar) borrar('NC_EMITIDAS', $borrar);
        return ['ok' => true, 'cantidad' => count($claves)];
    });
}

/* ---------- historial de créditos (cruce con la planilla de control) ---------- */
function historialCreditos($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'GERENCIA']);
    $r = saldos_clientes(); $plan = []; $cargado = '';
    foreach (leer('CREDITOS_CARGA') as $x) { $plan[$x['folio_key']] = $x; $c = (string)$x['cargado']; if ($c > $cargado) $cargado = $c; }
    $filas = []; $vistos = [];
    $add = function ($lista, $canal) use (&$filas, &$vistos, $plan) {
        foreach ((array)$lista as $c) foreach ($c['facturas'] as $f) {
            $f = (array)$f; $px = $plan[$f['folio_key']] ?? null; $vistos[$f['folio_key']] = 1;
            $filas[] = ['cliente' => $c['cliente'], 'rut' => $c['rut'], 'canal' => $canal, 'folio_key' => $f['folio_key'], 'tipo' => $f['tipo'], 'folio' => $f['folio'], 'fecha' => $f['fecha'],
                'dias' => $f['dias'], 'vendedor' => $f['vendedorNombre'] ?? '', 'credito' => (int)round($f['credito']), 'pagado' => (int)round($f['pagado']), 'saldo' => $f['saldo'], 'cheque' => !empty($f['cheque']),
                'origen' => ($f['origen'] ?? '') === 'CARGA' ? 'CARGA' : 'APP', 'enPlanilla' => (bool)$px, 'montoPlanilla' => $px ? (int)round(num($px['monto'])) : 0,
                'estadoPlanilla' => $px ? (string)$px['estado'] : '', 'obs' => ($f['obs'] ?? '') ?: ($px['obs'] ?? ''),
                'pagos' => array_map(fn($p) => ['fecha' => $p['fecha'], 'monto' => (int)round($p['monto']), 'forma' => $p['forma'], 'anterior' => !empty($p['anterior'])], (array)($f['pagos'] ?? []))];
        }
    };
    $add($r['clientes'], 'C'); $add($r['supermercados'] ?? [], 'S'); $add($r['distribuidores'] ?? [], 'D');
    $soloPlan = [];
    foreach ($plan as $k => $x) { if (isset($vistos[$k])) continue;
        $soloPlan[] = ['cliente' => (string)$x['cliente_excel'], 'rut' => $x['rut'] ?: '', 'canal' => 'C', 'folio_key' => $k, 'tipo' => $x['tipo'], 'folio' => (string)$x['folio'], 'fecha' => (string)$x['fecha'], 'dias' => 0,
            'vendedor' => (string)($x['vendedor'] ?: ''), 'credito' => (int)round(num($x['monto'])), 'pagado' => (int)round(num($x['monto'])), 'saldo' => 0, 'cheque' => false, 'origen' => 'CARGA', 'enPlanilla' => true,
            'montoPlanilla' => (int)round(num($x['monto'])), 'estadoPlanilla' => (string)$x['estado'], 'obs' => $x['obs'] ?: '', 'pagos' => [], 'soloPlanilla' => true]; }
    $abonos = 0; foreach ([$r['clientes'], $r['supermercados'] ?? [], $r['distribuidores'] ?? []] as $l) foreach ($l as $c) foreach ($c['abonos'] as $a) $abonos += $a['monto'];
    $enP = array_merge(array_values(array_filter($filas, fn($f) => $f['enPlanilla'])), $soloPlan);
    $plAbierta = array_values(array_filter($enP, fn($f) => !cred_cerrado($f['estadoPlanilla'])));
    return ['hoy' => $r['hoy'], 'cargado' => $cargado, 'filas' => array_merge($filas, $soloPlan), 'abonos' => $abonos,
        'planilla' => ['documentos' => count($plAbierta), 'monto' => array_sum(array_column($plAbierta, 'montoPlanilla')), 'saldoApp' => array_sum(array_column($plAbierta, 'saldo'))]];
}

/* ---------- boletas «CLIENTE BOLETA» por asignar (distribuidores) ---------- */
function listarBoletasSinCliente($token) {
    auth($token, ['RENDICION', 'SUPERVISOR', 'ADMIN', 'GERENCIA']);
    $desde = suma_dias(hoy(), -30); $boletas = [];
    foreach (leer('DOCUMENTOS') as $d) {
        if ((string)$d['fecha'] < $desde || !preg_match('/bol/i', (string)$d['tipo']) || es_guia($d['tipo']) || !es_oficina($d) || !es_boleta_generica($d) || tipo_cliente($d)) continue;
        $boletas[] = ['folio_key' => $d['folio_key'], 'fecha' => $d['fecha'], 'folio' => (string)$d['folio'], 'total' => (int)round(num($d['total'])), 'cliente' => $d['cliente'] ?: '', 'rut' => $d['rut'] ?: ''];
    }
    usort($boletas, fn($a, $b) => strcmp((string)$b['fecha'], (string)$a['fecha']) ?: ((int)$b['folio'] <=> (int)$a['folio']));
    $dist = []; foreach (cli_tipo() as $k => $v) if ($v[0] === 'D') $dist[] = ['tarjeta' => $v[2] ?? $v[1], 'nombre' => $v[1], 'rut' => $k . '-' . dv_rut((string)$k)];
    return ['boletas' => $boletas, 'distribuidores' => $dist];
}
